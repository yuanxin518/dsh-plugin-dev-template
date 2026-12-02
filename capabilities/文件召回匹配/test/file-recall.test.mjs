import test from 'node:test';
import assert from 'node:assert/strict';

import {
  basenameOf,
  buildAiMatchPrompt,
  buildClarificationMessage,
  buildGenerationPrompt,
  buildRepairPrompt,
  classifyFileType,
  composeTaskText,
  deliverableKey,
  extractFileMentions,
  guardAiMatches,
  mergeMatches,
  normalizeArtifactSpec,
  normalizeArtifactType,
  normalizeClarifications,
  parseAiMatchJson,
  recallArtifacts,
  recallArtifactsWithAi,
  recallExact,
  selectDeliverables,
  validateArtifacts,
} from '../src/index.mjs';

const SPEC = normalizeArtifactSpec({
  type: 'word',
  extensions: ['.docx'],
  description: 'Word 周报，至少包含本周进展、风险、下周计划',
  items: [
    { name: '本周周报.docx', type: 'word', extensions: ['.docx'], description: '本周进展、风险、下周计划' },
    { name: '风险清单.xlsx', type: 'excel', extensions: ['.xlsx'], description: '风险项、影响、责任人、截止时间' },
  ],
});

const DELIVERABLES = [
  { path: 'C:\\work\\20261202_本周周报_v2.docx', fileType: 'word', source: 'presented' },
  { path: 'C:\\work\\风险清单.xlsx', fileType: 'excel', source: 'presented' },
  { path: 'C:\\work\\会议纪要.docx', fileType: 'word', source: 'referenced' },
  { path: 'C:\\work\\本周周报.pdf', fileType: 'pdf', source: 'presented' },
];

test('规格归一化：中文类型、默认扩展名、文件名补扩展名', () => {
  const spec = normalizeArtifactSpec({
    type: 'Word 报告',
    items: [{ name: '本周周报', type: 'word', description: '周报' }],
  }, { source: 'human' });

  assert.equal(spec.type, 'word');
  assert.deepEqual(spec.extensions, ['.docx']);
  assert.equal(spec.items[0].name, '本周周报.docx');
  assert.equal(spec.items[0].required, true);
  assert.equal(spec.source, 'human');
});

test('类型归一化与扩展名分类', () => {
  assert.equal(normalizeArtifactType('Excel 表格'), 'excel');
  assert.equal(normalizeArtifactType('PPT 汇报'), 'ppt');
  assert.equal(classifyFileType('a.DOCX'), 'word');
  assert.equal(classifyFileType('a.xlsx'), 'excel');
  assert.equal(classifyFileType('a.md'), 'markdown');
  assert.equal(classifyFileType('a.unknown'), 'other');
  assert.equal(basenameOf('C:\\a\\b.docx'), 'b.docx');
});

test('生成提示词包含预期文件名、类型与 must/present 约束', () => {
  const prompt = buildGenerationPrompt(SPEC);
  assert.match(prompt, /必须严格满足/);
  assert.match(prompt, /本周周报\.docx/);
  assert.match(prompt, /风险清单\.xlsx/);
  assert.match(prompt, /不要加日期前缀/);
  assert.match(prompt, /present/);
});

test('精确召回：名称 + 类型同时匹配，大小写不敏感', () => {
  const exact = recallExact([
    { path: 'C:\\work\\本周周报.DOCX', fileType: 'word', source: 'presented' },
    { path: 'C:\\work\\本周周报.pdf', fileType: 'pdf', source: 'presented' },
  ], SPEC);

  assert.equal(exact.matches.length, 1);
  assert.equal(exact.matches[0].item.name, '本周周报.docx');
  assert.equal(exact.matches[0].matched, 'exact');
});

test('精确召回：名称相同但类型不同，不算命中', () => {
  const exact = recallExact([
    { path: 'C:\\work\\本周周报.pdf', fileType: 'pdf', source: 'presented' },
  ], SPEC);

  assert.equal(exact.matches.length, 0);
  assert.equal(exact.unmatchedExpected.length, 2);
});

test('AI 补充召回：精确未命中的模糊命名由 AI 补上', async () => {
  const callModel = async () => JSON.stringify({
    matches: [{ candidateId: 'd0', expectedIndex: 0, confidence: 0.92, reason: '文件名包含本周周报' }],
  });

  const result = await recallArtifacts({
    deliverables: DELIVERABLES,
    spec: SPEC,
    ai: { callModel },
  });

  assert.equal(result.exactCount, 1);
  assert.equal(result.aiCount, 1);
  assert.equal(result.selected.length, 2);
  const aiMatch = result.selected.find((item) => item.matched === 'ai');
  assert.equal(aiMatch.path, DELIVERABLES[0].path);
  assert.equal(aiMatch.expectedName, '本周周报.docx');
});

test('AI 规则校验：文件名不含预期主干、类型不符都拒绝', () => {
  const guarded = guardAiMatches({
    parsed: {
      matches: [
        { candidateId: 'd0', expectedIndex: 0, confidence: 0.95, reason: '会议纪要' },
        { candidateId: 'd1', expectedIndex: 0, confidence: 0.95, reason: '同名但 pdf' },
      ],
    },
    expected: [{ expectedIndex: 0, item: SPEC.items[0] }],
    deliverables: [DELIVERABLES[2], DELIVERABLES[3]],
  });

  assert.equal(guarded.accepted.length, 0);
  assert.equal(guarded.rejected[0].code, 'name_not_contains');
  assert.equal(guarded.rejected[1].code, 'type_mismatch');
});

test('AI 失败降级：精确结果仍然保留', async () => {
  const result = await recallArtifacts({
    deliverables: DELIVERABLES,
    spec: SPEC,
    ai: { callModel: async () => { throw new Error('model timeout'); } },
  });

  assert.equal(result.exactCount, 1);
  assert.equal(result.aiCount, 0);
  assert.match(result.aiError, /model timeout/);
  assert.equal(result.selected.length, 1);
  assert.equal(result.selected[0].path, DELIVERABLES[1].path);
});

test('AI 候选过滤：已精确占用的文件不再喂给 AI', async () => {
  let seenUser = '';
  const result = await recallArtifactsWithAi({
    spec: SPEC,
    expected: [{ expectedIndex: 0, item: SPEC.items[0] }],
    deliverables: DELIVERABLES,
    usedPaths: new Set([deliverableKey(DELIVERABLES[1])]),
    callModel: async ({ user }) => {
      seenUser = user;
      return '{"matches":[]}';
    },
  });

  assert.equal(result.error, null);
  assert.equal(seenUser.includes('风险清单.xlsx'), false);
  assert.equal(seenUser.includes('20261202_本周周报_v2.docx'), true);
});

test('AI 提示词包含“至少要包含”和“类型必须”', () => {
  const prompt = buildAiMatchPrompt({
    spec: SPEC,
    expected: [{ expectedIndex: 0, item: SPEC.items[0] }],
    deliverables: DELIVERABLES,
  });

  assert.match(prompt.system, /至少要包含/);
  assert.match(prompt.system, /类型必须/);
  assert.match(prompt.user, /expectedIndex=0/);
  assert.match(prompt.user, /candidateId=d0/);
});

test('AI JSON 解析容忍代码块', () => {
  const parsed = parseAiMatchJson('```json\n{"matches":[]}\n```');
  assert.deepEqual(parsed.matches, []);
});

test('合并顺序：精确优先于 AI', () => {
  const exact = {
    expectedIndex: 0,
    item: SPEC.items[0],
    deliverable: { path: 'C:\\work\\本周周报.docx' },
    matched: 'exact',
  };
  const ai = {
    expectedIndex: 0,
    item: SPEC.items[0],
    deliverable: { path: 'C:\\work\\20261202_本周周报_v2.docx' },
    matched: 'ai',
  };
  const merged = mergeMatches([exact], [ai]);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].deliverable.path, 'C:\\work\\本周周报.docx');
});

test('最终校验：缺失、类型不符与可选缺省', () => {
  const missing = validateArtifacts(SPEC, [{ path: 'C:\\work\\风险清单.xlsx', fileType: 'excel' }]);
  assert.equal(missing.passed, false);
  assert.equal(missing.missing.length, 1);
  assert.equal(missing.missing[0].name, '本周周报.docx');
  assert.match(missing.report, /本周周报\.docx/);

  const passed = validateArtifacts(SPEC, [
    { path: 'C:\\work\\本周周报.docx', fileType: 'word' },
    { path: 'C:\\work\\风险清单.xlsx', fileType: 'excel' },
  ]);
  assert.equal(passed.passed, true);

  const optionalSpec = normalizeArtifactSpec({
    type: 'word',
    items: [{ name: '可选.docx', type: 'word', description: '可选', required: false }],
  });
  const optional = validateArtifacts(optionalSpec, []);
  assert.equal(optional.passed, true);
  assert.equal(optional.optionalMissing.length, 1);
});

test('补齐提示包含缺失文件名', () => {
  const prompt = buildRepairPrompt(SPEC, [{ name: '本周周报.docx', description: '本周进展' }]);
  assert.match(prompt, /最终校验未通过/);
  assert.match(prompt, /本周周报\.docx/);
  assert.match(prompt, /补齐/);
});

test('无规格时回退到 presented 列表', () => {
  const selected = selectDeliverables({ deliverables: DELIVERABLES, spec: null, matches: [] });
  assert.equal(selected.length, DELIVERABLES.length);
  assert.equal(selected[0].matched, 'presented');
});

const CLARIFICATIONS = {
  questions: [{
    id: 'format',
    header: '产物',
    question: '选择产物格式',
    options: [{ label: 'Word' }, { label: 'Excel' }],
  }],
  answers: [{
    id: 'format',
    selected: ['Word'],
    custom: '再加一份风险清单.xlsx，内容至少包含风险项和责任人',
  }],
};

test('对话澄清：兼容 questions/answers 的选项 + 补充结构', () => {
  const list = normalizeClarifications(CLARIFICATIONS);
  assert.equal(list.length, 1);
  assert.equal(list[0].question, '选择产物格式');
  assert.deepEqual(list[0].selected, ['Word']);
  assert.match(list[0].supplement, /风险清单\.xlsx/);

  const text = composeTaskText({ prompt: '整理本周工作，生成周报', clarifications: CLARIFICATIONS });
  assert.match(text, /原始任务/);
  assert.match(text, /选择：Word/);
  assert.match(text, /补充：再加一份风险清单\.xlsx/);
});

test('补充内容提取文件名：支持“再加一份”、反引号和中文标点', () => {
  const mentions = extractFileMentions('再加一份风险清单.xlsx 和 `进度表.xlsx`，另外 报告.docx。');
  const names = mentions.map((item) => item.name);
  assert.ok(names.includes('风险清单.xlsx'));
  assert.ok(names.includes('进度表.xlsx'));
  assert.ok(names.includes('报告.docx'));
});

test('规格归一化：产物类型选项生效，补充内容中的文件进入预期清单', () => {
  const spec = normalizeArtifactSpec(null, {
    prompt: '整理本周工作，生成周报',
    clarifications: CLARIFICATIONS,
  });

  assert.equal(spec.type, 'word');
  assert.match(spec.description, /补充要求/);
  assert.ok(spec.items.some((item) => item.name === '风险清单.xlsx'));
});

test('生成提示词包含已确认的选项与补充内容', () => {
  const spec = normalizeArtifactSpec(null, {
    prompt: '整理本周工作，生成周报',
    clarifications: CLARIFICATIONS,
  });
  const prompt = buildGenerationPrompt(spec, { clarifications: CLARIFICATIONS });

  assert.match(prompt, /已确认的对话选择/);
  assert.match(prompt, /选择：Word/);
  assert.match(prompt, /补充：再加一份风险清单\.xlsx/);
  assert.match(prompt, /风险清单\.xlsx/);
});

test('补充答复后可生成一条更新产物要求的回发消息', () => {
  const spec = normalizeArtifactSpec(null, {
    prompt: '整理本周工作，生成周报',
    clarifications: CLARIFICATIONS,
  });
  const message = buildClarificationMessage(spec, CLARIFICATIONS);

  assert.match(message, /最终产物要求/);
  assert.match(message, /本周周报|Word/);
  assert.match(message, /风险清单\.xlsx/);
});

test('AI 匹配提示词带确认选择，并明确禁止向用户提问', () => {
  const spec = normalizeArtifactSpec({
    type: 'word',
    items: [{ name: '本周周报.docx', type: 'word', extensions: ['.docx'], description: '周报' }],
  });
  const prompt = buildAiMatchPrompt({
    spec,
    expected: [{ expectedIndex: 0, item: spec.items[0] }],
    deliverables: DELIVERABLES,
    clarifications: CLARIFICATIONS,
  });

  assert.match(prompt.system, /不要向用户提问/);
  assert.match(prompt.system, /只输出 JSON/);
  assert.match(prompt.user, /已确认的对话选择/);
  assert.match(prompt.user, /选择：Word/);
});