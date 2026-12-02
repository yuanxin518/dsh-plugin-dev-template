import {
  basenameOf,
  classifyFileType,
  extensionOf,
  nameContainsExpected,
  normalizeArtifactType,
  normalizeClarifications,
  typeMatches,
} from './spec.mjs';

export const AI_MATCH_SYSTEM_PROMPT = [
  '你是「文件召回匹配器」。只判断候选文件是否就是预期产物，不评价内容质量。',
  '',
  '这是内部匹配调用：不要向用户提问，不要请求补充，不要调用工具；只输出 JSON。信息不足就返回空匹配。',
  '',
  '判断一个候选是否匹配某个预期，必须同时满足：',
  '1. 候选文件名（不含目录）至少要包含预期文件名的主干（去掉扩展名）。例如预期“本周周报.docx”，候选“20261202_本周周报_v2.docx”可以；候选“会议纪要.docx”不可以。',
  '2. 候选类型必须是预期类型，并且扩展名在允许扩展名内。',
  '3. 仅内容主题相似不算匹配；文件名不包含预期主干就不匹配。',
  '4. 不确定就不匹配，不要猜；不要编造候选。',
  '',
  '只输出一个合法 JSON 对象，不要 Markdown 代码块：',
  '{"matches":[{"candidateId":"d0","expectedIndex":0,"confidence":0.92,"reason":"文件名包含“本周周报”，类型为 docx"}]}',
].join('\n');

function deliverableKey(deliverable) {
  return String(deliverable?.path ?? '').replace(/\\/g, '/').toLowerCase();
}

function extensionText(item) {
  return Array.isArray(item?.extensions) && item.extensions.length > 0
    ? item.extensions.join(', ')
    : '不限';
}

/**
 * 构造 AI 补充召回提示词。
 * @param {{spec: object, expected: Array<{expectedIndex: number, item: object}>, deliverables: object[], clarifications?: object|object[]}} input
 */
export function buildAiMatchPrompt({ spec, expected, deliverables, clarifications }) {
  const confirmed = normalizeClarifications(clarifications);
  const confirmationLines = confirmed.map((entry, index) => {
    const title = [entry.header, entry.question].filter(Boolean).join(' · ') || `确认项 ${index + 1}`;
    const lines = [`- ${title}`];
    if (entry.options.length > 0) {
      lines.push(`  可选：${entry.options.map((option) => option.label).join(' / ')}`);
    }
    if (entry.selected.length > 0) lines.push(`  选择：${entry.selected.join('、')}`);
    if (entry.supplement) lines.push(`  补充：${entry.supplement}`);
    return lines.join('\n');
  });
  const expectedLines = expected.map(({ expectedIndex, item }, index) => {
    return `${index + 1}. expectedIndex=${expectedIndex}；文件名：${item.name}；类型：${normalizeArtifactType(item.type)}；允许扩展名：${extensionText(item)}；内容要求：${item.description || '按任务要求'}`;
  });
  const candidateLines = deliverables.map((deliverable, index) => {
    const type = normalizeArtifactType(deliverable?.fileType || classifyFileType(deliverable?.path));
    return `- candidateId=d${index}；文件名：${basenameOf(deliverable?.path)}；类型：${type}；扩展名：${extensionOf(deliverable?.path) || '无'}；路径：${deliverable?.path ?? ''}`;
  });

  return {
    system: AI_MATCH_SYSTEM_PROMPT,
    user: [
      ...(confirmationLines.length > 0
        ? ['## 已确认的对话选择（作为匹配依据，必须遵守）', ...confirmationLines, '']
        : []),
      '## 预期产物',
      ...(expectedLines.length > 0 ? expectedLines : ['（无）']),
      '',
      '## 候选文件',
      ...(candidateLines.length > 0 ? candidateLines : ['（无）']),
      '',
      '只返回 JSON，没有匹配就返回 {"matches":[]}。',
    ].join('\n'),
  };
}

/** 从模型输出里抽取 JSON；容忍 ```json 代码块和前后解释文字。 */
export function parseAiMatchJson(text) {
  const trimmed = String(text ?? '').trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  const parse = (value) => {
    const parsed = JSON.parse(value);
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.matches)) {
      throw new Error('AI 返回缺少 matches 数组');
    }
    return parsed;
  };
  try {
    return parse(candidate);
  } catch {
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start !== -1 && end > start) {
      return parse(candidate.slice(start, end + 1));
    }
    throw new Error(`模型未返回合法 JSON（片段：${trimmed.slice(0, 180) || '(空)'}）`);
  }
}

/**
 * 对 AI 返回做规则校验。AI 只能补充，不能编造候选、不能违反名称/类型约束。
 * @param {{parsed: {matches: object[]}, expected: Array<{expectedIndex: number, item: object}>, deliverables: object[], minConfidence?: number}} input
 */
export function guardAiMatches({ parsed, expected, deliverables, minConfidence = 0.6 }) {
  const candidateById = new Map(deliverables.map((deliverable, index) => [`d${index}`, deliverable]));
  const expectedByIndex = new Map(expected.map((entry) => [entry.expectedIndex, entry]));
  const accepted = [];
  const rejected = [];
  const seenCandidates = new Set();
  const seenExpected = new Set();

  for (const raw of Array.isArray(parsed?.matches) ? parsed.matches : []) {
    const candidateId = String(raw?.candidateId ?? '');
    const expectedIndex = Number(raw?.expectedIndex);
    const confidence = Number(raw?.confidence);
    const reason = String(raw?.reason ?? '');
    const candidate = candidateById.get(candidateId);
    const expectedEntry = expectedByIndex.get(expectedIndex);

    let code = '';
    if (!candidate) code = 'unknown_candidate';
    else if (!expectedEntry || !String(expectedEntry.item?.name ?? '').trim()) code = 'unknown_expected';
    else if (!Number.isFinite(confidence) || confidence < minConfidence) code = 'low_confidence';
    else if (seenCandidates.has(candidateId)) code = 'duplicate_candidate';
    else if (seenExpected.has(expectedIndex)) code = 'duplicate_expected';
    else if (!nameContainsExpected(basenameOf(candidate.path), expectedEntry.item.name)) code = 'name_not_contains';
    else if (!typeMatches(expectedEntry.item, candidate)) code = 'type_mismatch';

    if (code) {
      rejected.push({ candidateId, expectedIndex, confidence, reason, code });
      continue;
    }

    seenCandidates.add(candidateId);
    seenExpected.add(expectedIndex);
    accepted.push({
      expectedIndex,
      item: expectedEntry.item,
      deliverable: candidate,
      matched: 'ai',
      confidence,
      reason: reason || 'AI 补充匹配',
    });
  }

  return { accepted, rejected };
}

/**
 * AI 补充召回：只喂“未命中的带名预期”和“未被占用的候选”。
 * 失败时降级为空结果，不影响精确召回。
 * @param {{spec: object, expected: Array<{expectedIndex: number, item: object}>, deliverables: object[], usedPaths?: Set<string>, callModel?: Function, minConfidence?: number, signal?: AbortSignal, clarifications?: object|object[]}} input
 */
export async function recallArtifactsWithAi({
  spec,
  expected,
  deliverables,
  usedPaths,
  callModel,
  minConfidence = 0.6,
  signal,
  clarifications,
}) {
  const used = usedPaths instanceof Set ? usedPaths : new Set();
  const candidates = (Array.isArray(deliverables) ? deliverables : [])
    .filter((deliverable) => !used.has(deliverableKey(deliverable)));
  const namedExpected = (Array.isArray(expected) ? expected : [])
    .filter((entry) => String(entry?.item?.name ?? '').trim());

  if (namedExpected.length === 0 || candidates.length === 0) {
    return { matches: [], rejected: [], error: null, prompt: null };
  }
  if (typeof callModel !== 'function') {
    return { matches: [], rejected: [], error: 'callModel_missing', prompt: null };
  }

  const prompt = buildAiMatchPrompt({
    spec,
    expected: namedExpected,
    deliverables: candidates,
    clarifications,
  });
  try {
    const raw = await callModel({ system: prompt.system, user: prompt.user, signal });
    const parsed = parseAiMatchJson(raw);
    const guarded = guardAiMatches({
      parsed,
      expected: namedExpected,
      deliverables: candidates,
      minConfidence,
    });
    return { matches: guarded.accepted, rejected: guarded.rejected, error: null, prompt };
  } catch (error) {
    return {
      matches: [],
      rejected: [],
      error: error instanceof Error ? error.message : String(error),
      prompt,
    };
  }
}