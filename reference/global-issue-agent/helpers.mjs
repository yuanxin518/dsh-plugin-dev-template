import { existsSync, statSync } from 'node:fs';
import { isAbsolute, resolve } from 'node:path';

export const ARTIFACT_TYPES = [
  'word',
  'excel',
  'ppt',
  'pdf',
  'markdown',
  'html',
  'code',
  'image',
  'text',
  'other',
];

export const ARTIFACT_DEFAULT_EXTENSIONS = {
  word: ['.docx'],
  excel: ['.xlsx'],
  ppt: ['.pptx'],
  pdf: ['.pdf'],
  markdown: ['.md'],
  html: ['.html'],
  code: [],
  image: ['.png'],
  text: ['.txt'],
  other: [],
};

const EXT_TO_TYPE = new Map([
  ['doc', 'word'],
  ['docx', 'word'],
  ['xls', 'excel'],
  ['xlsx', 'excel'],
  ['csv', 'excel'],
  ['ppt', 'ppt'],
  ['pptx', 'ppt'],
  ['pdf', 'pdf'],
  ['md', 'markdown'],
  ['markdown', 'markdown'],
  ['html', 'html'],
  ['htm', 'html'],
  ['png', 'image'],
  ['jpg', 'image'],
  ['jpeg', 'image'],
  ['webp', 'image'],
  ['gif', 'image'],
  ['svg', 'image'],
  ['txt', 'text'],
  ['log', 'text'],
  ['js', 'code'],
  ['mjs', 'code'],
  ['cjs', 'code'],
  ['ts', 'code'],
  ['tsx', 'code'],
  ['jsx', 'code'],
  ['py', 'code'],
  ['go', 'code'],
  ['json', 'code'],
  ['yml', 'code'],
  ['yaml', 'code'],
  ['css', 'code'],
  ['sh', 'code'],
  ['ps1', 'code'],
]);

export function classifyFileExtension(filePath) {
  const clean = String(filePath || '').trim().replace(/\\/g, '/');
  const base = clean.slice(clean.lastIndexOf('/') + 1);
  const dot = base.lastIndexOf('.');
  if (dot <= 0 || dot === base.length - 1) return 'other';
  const ext = base.slice(dot + 1).toLowerCase();
  return EXT_TO_TYPE.get(ext) || 'other';
}

export function normalizeArtifactType(rawType) {
  const value = String(rawType || '').trim().toLowerCase();
  if (ARTIFACT_TYPES.includes(value)) return value;
  if (/word|docx?|文档/.test(value)) return 'word';
  if (/excel|xlsx?|csv|表格/.test(value)) return 'excel';
  if (/ppt|pptx?|幻灯片|演示/.test(value)) return 'ppt';
  if (/pdf/.test(value)) return 'pdf';
  if (/md|markdown/.test(value)) return 'markdown';
  if (/html?|网页/.test(value)) return 'html';
  if (/code|script|js|ts|py|代码|插件|脚本/.test(value)) return 'code';
  if (/img|image|png|jpg|svg|图片/.test(value)) return 'image';
  if (/txt|text|文本/.test(value)) return 'text';
  return 'other';
}

export function inferArtifactSpecFromPrompt(promptText) {
  const text = String(promptText || '');
  let type = 'markdown';
  if (/word|docx|\bdoc\b|报告/i.test(text) && /word|docx/i.test(text)) type = 'word';
  else if (/excel|xlsx|表格/i.test(text)) type = 'excel';
  else if (/ppt|pptx|幻灯片|演示文稿/i.test(text)) type = 'ppt';
  else if (/pdf/i.test(text)) type = 'pdf';
  else if (/代码|插件|脚本|开发|实现|修复|bug/i.test(text)) type = 'code';
  else if (/报告|文档|总结|整理|说明/i.test(text)) type = 'markdown';
  else type = 'other';

  const extensions = ARTIFACT_DEFAULT_EXTENSIONS[type] || [];
  return {
    type,
    extensions,
    description: text.trim()
      ? `依据任务要求生成 ${type === 'other' ? '对应格式' : type} 产物（${text.trim().slice(0, 80)}）`
      : '生成对应产物文件并使用 present 声明输出路径',
    items: [],
    source: 'ai',
  };
}

export function normalizeArtifactSpec(rawSpec, fallbackPrompt = '', source = 'ai') {
  if (!rawSpec || typeof rawSpec !== 'object') {
    return inferArtifactSpecFromPrompt(fallbackPrompt);
  }
  const type = normalizeArtifactType(rawSpec.type);
  const rawExts = Array.isArray(rawSpec.extensions) ? rawSpec.extensions : [];
  const extensions = rawExts
    .map((e) => String(e || '').trim())
    .filter(Boolean)
    .map((e) => (e.startsWith('.') ? e.toLowerCase() : `.${e.toLowerCase()}`));
  const finalExts = extensions.length ? [...new Set(extensions)] : (ARTIFACT_DEFAULT_EXTENSIONS[type] || []);
  const description = String(rawSpec.description || '').trim()
    || inferArtifactSpecFromPrompt(fallbackPrompt).description;
  const items = Array.isArray(rawSpec.items)
    ? rawSpec.items
        .filter((item) => item && typeof item === 'object' && (String(item.description || '').trim() || String(item.name || '').trim()))
        .map((item) => {
          const itemType = normalizeArtifactType(item.type);
          const itemExts = Array.isArray(item.extensions)
            ? item.extensions
                .map((e) => String(e || '').trim())
                .filter(Boolean)
                .map((e) => (e.startsWith('.') ? e.toLowerCase() : `.${e.toLowerCase()}`))
            : (ARTIFACT_DEFAULT_EXTENSIONS[itemType] || []);
          const name = String(item.name || '').trim();
          return {
            ...(name ? { name } : {}),
            type: itemType,
            extensions: itemExts,
            description: String(item.description || '').trim() || (name ? `预期产物文件：${name}` : '预期产物'),
          };
        })
    : [];

  return {
    type,
    extensions: finalExts,
    description,
    items,
    source: rawSpec.source === 'human' ? 'human' : source,
  };
}

function basenamePosix(filePath) {
  const normalized = String(filePath || '').replace(/\\/g, '/');
  return normalized.slice(normalized.lastIndexOf('/') + 1).toLowerCase();
}

function expectedNameOf(item) {
  return String(item?.name || '').trim().toLowerCase();
}

/**
 * Filter collected deliverables against the expected artifact spec so unrelated
 * output files never surface. Matching ladder per deliverable:
 *   1. exact expected-name match (basename equality, case-insensitive);
 *   2. AI-analysis match — same expected type, and the expected name (or its
 *      leading tokens) appears in the file's path, or only one expected item
 *      of that type exists;
 *   3. type-only match when the spec declares no named items.
 * Presented files with no expectation at all are kept as a fallback so real
 * outputs are never hidden when the spec is empty.
 * @param deliverables - collected deliverables (presented/tool/referenced).
 * @param spec - normalized artifact spec, may be null.
 * @returns filtered deliverables annotated with `matched: 'name'|'ai'|'type'|'presented'`.
 */
export function filterDeliverablesBySpec(deliverables, spec) {
  const list = Array.isArray(deliverables) ? deliverables : [];
  const items = Array.isArray(spec?.items) ? spec.items.filter((i) => i && (expectedNameOf(i) || i.type)) : [];
  if (!spec || list.length === 0) {
    return list.map((d) => ({ ...d, matched: d.source === 'presented' ? 'presented' : 'type' }));
  }

  const named = items.filter((i) => expectedNameOf(i));
  const scored = list.map((d) => {
    const base = basenamePosix(d.path);
    const ext = base.includes('.') ? base.slice(base.lastIndexOf('.')).toLowerCase() : '';
    // 1. exact name match
    for (const item of named) {
      const expected = expectedNameOf(item);
      if (base === expected) return { ...d, matched: 'name' };
    }
    // 2. AI-analysis match: same expected type + name tokens in path, or unique type expectation
    for (const item of items) {
      const expected = expectedNameOf(item);
      const sameType = !item.type || item.type === d.fileType
        || (Array.isArray(item.extensions) && item.extensions.includes(ext));
      if (!sameType) continue;
      if (expected) {
        const stem = expected.replace(/\.[a-z0-9]+$/i, '');
        const tokens = stem.split(/[\s_\-.]+/).filter((tk) => tk.length >= 2);
        const hit = tokens.some((tk) => base.includes(tk)) || base.includes(stem);
        if (hit) return { ...d, matched: 'ai' };
      } else if (items.filter((i) => !expectedNameOf(i)).length === 1) {
        return { ...d, matched: 'ai' };
      }
    }
    return null;
  }).filter(Boolean);

  if (scored.length > 0) return scored;

  // Nothing matched a named expectation: keep presented outputs so real results stay visible.
  const presented = list.filter((d) => d.source === 'presented').map((d) => ({ ...d, matched: 'presented' }));
  return presented.length > 0 ? presented : list.slice(0, 1).map((d) => ({ ...d, matched: 'presented' }));
}

export function extractText(data) {
  const parts = data?.message?.content ?? data?.content ?? [];
  return parts.filter((p) => p?.type === 'text').map((p) => p.text).join('\n').trim();
}

export function parseJsonFromLlm(rawText) {
  const trimmed = String(rawText || '').trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  try {
    return JSON.parse(candidate);
  } catch {
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(candidate.slice(start, end + 1));
      } catch {
        // fall through
      }
    }
    const preview = trimmed ? trimmed.slice(0, 180).replace(/\s+/g, ' ') : '(模型输出为空)';
    throw new Error(`模型未返回合法的 JSON 分流结果（原始输出片段：${preview}）`);
  }
}

function defaultIsRegularFile(filePath) {
  try {
    return existsSync(filePath) && statSync(filePath).isFile();
  } catch {
    return false;
  }
}

function mutationArgumentPath(name, argsRaw) {
  let args;
  try {
    args = JSON.parse(argsRaw);
  } catch {
    return null;
  }
  if (!args || typeof args !== 'object') return null;
  if (name === 'write' || name === 'edit') {
    return typeof args.file_path === 'string' && args.file_path.trim() ? args.file_path.trim() : null;
  }
  if (name === 'str_replace_editor') {
    return typeof args.path === 'string' && args.path.trim() ? args.path.trim() : null;
  }
  return null;
}

function resolveMaybeRelative(filePath, cwd) {
  const clean = String(filePath || '').trim();
  if (!clean) return '';
  if (isAbsolute(clean) || /^[A-Za-z]:[/\\]/.test(clean) || clean.startsWith('\\\\')) return clean;
  return cwd ? resolve(cwd, clean) : clean;
}

const pathStopChars = [...'<>"\u201C\u201D\uFF08\uFF09\u3010\u3011\uFF0C\u3002\uFF1B\uFF01\uFF1F`\'()'];
const pathClass = `[^\\s${pathStopChars.map((ch) => `\\u{${ch.codePointAt(0).toString(16)}}`).join('')}]+`;
const winPathPattern = new RegExp(`[A-Za-z]:[\\\\/](?:${pathClass})`, 'gu');

export function referencedFilesOf(text, cwd = '', isRegularFile = defaultIsRegularFile) {
  const found = new Map();
  const str = String(text || '');
  for (const match of str.matchAll(/file:\/\/\/([A-Za-z]:\/[^)\s"'<>#]+)(?:#[^)\s"'<>]*)?/gu)) {
    let decoded = match[1];
    try {
      decoded = decodeURIComponent(decoded);
    } catch {
      // keep raw
    }
    const nativePath = decoded.replace(/\//g, '\\');
    const key = nativePath.toLowerCase();
    if (!found.has(key) && isRegularFile(nativePath)) {
      found.set(key, {
        path: nativePath,
        fileType: classifyFileExtension(nativePath),
        source: 'referenced',
      });
    }
  }
  for (const raw of str.match(winPathPattern) ?? []) {
    const clean = raw.replace(/[).,;:'"`]+$/u, '');
    if (clean.length < 4) continue;
    const key = clean.toLowerCase();
    if (!found.has(key) && isRegularFile(clean)) {
      found.set(key, {
        path: clean,
        fileType: classifyFileExtension(clean),
        source: 'referenced',
      });
    }
  }
  if (cwd) {
    const markdownOrQuoted = str.matchAll(/`([^`\r\n]+\.[A-Za-z0-9]{1,8})`|\]\(([^)\r\n]+)\)/g);
    for (const match of markdownOrQuoted) {
      const candidate = (match[1] || match[2] || '').trim().split('#')[0];
      if (!candidate || /^https?:\/\//i.test(candidate)) continue;
      const resolved = resolveMaybeRelative(candidate, cwd);
      const key = resolved.toLowerCase();
      if (!found.has(key) && isRegularFile(resolved)) {
        found.set(key, {
          path: resolved,
          fileType: classifyFileExtension(resolved),
          source: 'referenced',
        });
      }
    }
  }
  return [...found.values()];
}

function collectDeliverablesFromEvents(turnEvents, assistantText, options = {}) {
  const cwd = options.cwd || '';
  const isRegularFile = options.isRegularFile || defaultIsRegularFile;
  const byKey = new Map();
  const calls = new Map();

  function addItem(rawPath, source, description) {
    const resolved = resolveMaybeRelative(rawPath, cwd);
    if (!resolved) return;
    const key = resolved.toLowerCase();
    const existing = byKey.get(key);
    const priority = { presented: 3, tool: 2, referenced: 1 };
    if (existing && priority[existing.source] >= priority[source]) return;
    byKey.set(key, {
      path: resolved,
      fileType: classifyFileExtension(resolved),
      source,
      ...(description ? { description } : existing?.description ? { description: existing.description } : {}),
    });
  }

  for (const event of turnEvents) {
    const d = event.data ?? {};
    if (event.type === 'deliverables/presented' && Array.isArray(d.files)) {
      for (const file of d.files) {
        if (typeof file?.path === 'string' && file.path.trim()) {
          addItem(file.path, 'presented', typeof file.description === 'string' ? file.description : undefined);
        }
      }
    } else if (event.type === 'tool/call') {
      const callId = String(d.callId ?? '');
      const argPath = mutationArgumentPath(d.name, d.arguments);
      if (callId && argPath) calls.set(callId, argPath);
    } else if (event.type === 'tool/result') {
      const msg = d.message;
      if (msg && msg.isError !== true) {
        const callId = String(msg.source?.callId ?? '');
        const argPath = calls.get(callId);
        if (argPath) {
          const metaPath = typeof d.meta?.path === 'string' && d.meta.path.trim() ? d.meta.path.trim() : argPath;
          const resolved = resolveMaybeRelative(metaPath, cwd);
          if (isRegularFile(resolved)) {
            addItem(resolved, 'tool');
          }
        }
      }
    }
  }

  for (const ref of referencedFilesOf(assistantText, cwd, isRegularFile)) {
    addItem(ref.path, 'referenced');
  }

  return [...byKey.values()];
}

/** Map a durable `turn/end.reason.kind` onto an issue-level outcome status. */
export function turnEndStatusOf(reasonKind) {
  switch (reasonKind) {
    case 'completed':
    case 'max-tokens':
      return 'completed';
    case 'blocked':
      return 'waiting_human';
    case 'aborted':
    case 'cancelled':
      return 'cancelled';
    default:
      return 'failed';
  }
}

function endReasonToOutcome(reasonKind, reason, summary) {
  const status = turnEndStatusOf(reasonKind);
  return {
    status,
    summary,
    error: status === 'completed'
      ? ''
      : status === 'cancelled'
        ? '对话已被停止或中断（reason: ' + (reasonKind || 'unknown') + '）'
        : status === 'waiting_human'
          ? '对话在轮次内等待用户决策（如计划评审或阻塞确认）'
          : (reason?.error?.message ?? reason?.message ?? reasonKind),
  };
}

export function readTurnOutcome(events, requestId, options = {}) {
  let turn = null;
  let currentTurn = null;
  for (const event of events) {
    const d = event.data ?? {};
    if (event.type === 'turn/start') {
      currentTurn = Number.isSafeInteger(d.turn) ? d.turn : null;
    }
    const msgTurn = Number.isSafeInteger(d.turn) ? d.turn : currentTurn;
    if (event.type === 'user/message' && d.source?.rpcId === requestId && msgTurn !== null) {
      turn = msgTurn;
    }
    if (event.type === 'turn/end') {
      currentTurn = null;
    }
  }
  if (turn === null) return null;

  const turnEvents = [];
  let summary = '';
  let allAssistantText = '';
  let endReason = null;
  let inTurn = false;

  for (const event of events) {
    const d = event.data ?? {};
    if (event.type === 'turn/start' && d.turn === turn) inTurn = true;
    const matchTurn = Number.isSafeInteger(d.turn) ? d.turn === turn : inTurn;
    if (!matchTurn) continue;
    turnEvents.push(event);
    if (event.type === 'assistant/message' && !d.interrupted) {
      const text = extractText(d);
      if (text) {
        summary = text;
        allAssistantText = `${allAssistantText}\n${text}`;
      }
    }
    if (event.type === 'turn/end') {
      endReason = d.reason ?? {};
      inTurn = false;
    }
  }

  if (!endReason) return null;
  const reasonKind = endReason.kind ?? '';
  const deliverables = collectDeliverablesFromEvents(turnEvents, allAssistantText, options);
  return {
    turn,
    ...endReasonToOutcome(reasonKind, endReason, summary),
    deliverables,
  };
}

export function readLatestTurnOutcome(events, options = {}) {
  let lastTurnEnd = null;
  let currentTurn = null;
  let currentTurnEvents = [];
  let lastAssistant = '';
  let allAssistant = '';

  for (const event of events) {
    const d = event.data ?? {};
    if (event.type === 'turn/start') {
      currentTurn = Number.isSafeInteger(d.turn) ? d.turn : null;
      currentTurnEvents = [event];
      lastAssistant = '';
      allAssistant = '';
      continue;
    }
    currentTurnEvents.push(event);
    if (event.type === 'assistant/message' && !d.interrupted) {
      const text = extractText(d);
      if (text) {
        lastAssistant = text;
        allAssistant = `${allAssistant}\n${text}`;
      }
    }
    if (event.type === 'turn/end') {
      const reason = d.reason ?? {};
      lastTurnEnd = {
        turn: currentTurn,
        ...endReasonToOutcome(reason.kind ?? '', reason, lastAssistant),
        deliverables: collectDeliverablesFromEvents(currentTurnEvents, allAssistant, options),
      };
    }
  }
  return lastTurnEnd;
}

export function extractDeliverablesFromEvents(events, options = {}) {
  let allAssistant = '';
  for (const event of events) {
    if (event.type === 'assistant/message' && !event.data?.interrupted) {
      const text = extractText(event.data);
      if (text) allAssistant = `${allAssistant}\n${text}`;
    }
  }
  return collectDeliverablesFromEvents(events, allAssistant, options);
}

/**
 * Detect an unmatched durable approval ask: the latest `approval/asked` event
 * with no later `approval/decided` on the same request id.
 * @param events - complete session event list.
 * @returns `{ waiting: true, toolName?, reason? }` when an approval is open.
 */
export function readPendingApprovalFromEvents(events) {
  const asked = new Map();
  const decided = new Set();
  for (const event of events) {
    const d = event.data ?? {};
    if (event.type === 'approval/asked') {
      if (typeof d.approvalRequestId === 'string') {
        asked.set(d.approvalRequestId, { toolName: d.toolName, reason: d.reason });
      }
    } else if (event.type === 'approval/decided') {
      if (typeof d.approvalRequestId === 'string') decided.add(d.approvalRequestId);
    }
  }
  for (const [id, info] of asked) {
    if (!decided.has(id)) return { waiting: true, ...info };
  }
  return { waiting: false };
}

/**
 * Classify one live session's interaction phase using the official
 * `sessionController.state()` vocabulary (`running`, `queue`, `pendingInput`
 * where pendingInput members are `'approval' | 'question' | 'other'`) plus a
 * durable-event fallback for cold or unavailable state reads.
 * @param sessionState - passive state sample, or `{ _error }` on read failure.
 * @param events - complete session event list (may be empty).
 * @returns one of `waiting_approval`, `waiting_question`, `waiting_input`,
 *   `running`, `queued`, `idle`, `cold`, `unknown`.
 */
export function classifySessionPhase(sessionState, events) {
  if (sessionState && !sessionState._error) {
    const pending = Array.isArray(sessionState.pendingInput) ? sessionState.pendingInput : [];
    if (pending.includes('approval')) return 'waiting_approval';
    if (pending.includes('question')) return 'waiting_question';
    if (pending.length > 0) return 'waiting_input';
    if (sessionState.running) return 'running';
    if (Array.isArray(sessionState.queue) && sessionState.queue.length > 0) return 'queued';
    if (sessionState.active === false) return 'cold';
    return 'idle';
  }
  // Durable fallback: an unmatched approval/asked pair means the session is blocked on a decision.
  if (readPendingApprovalFromEvents(events).waiting) return 'waiting_approval';
  return 'unknown';
}

function encodeSegment(segment) {
  return encodeURIComponent(segment).replace(/%3A/gi, ':');
}

function encodePath(pathStr) {
  return pathStr.split('/').map(encodeSegment).join('/');
}

export function buildSessionFileAddress(sessionId, cwd, filePath) {
  const normalized = String(filePath || '').replace(/\\/g, '/').replace(/^(?:\.\/)+/, '');
  const isAbs = normalized.startsWith('/') || /^[A-Za-z]:\//.test(normalized) || normalized.startsWith('//');
  let target = normalized;
  if (isAbs && cwd) {
    const root = String(cwd).replace(/\\/g, '/').replace(/\/+$/, '');
    if (root && normalized.toLowerCase().startsWith(`${root.toLowerCase()}/`)) {
      target = normalized.slice(root.length + 1);
    }
  }
  return `dsh-resource://file/session/${encodeSegment(sessionId)}/${encodePath(target)}`;
}
