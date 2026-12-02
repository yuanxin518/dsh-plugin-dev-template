import {
  basenameOf,
  normalizeArtifactType,
  normalizeForCompare,
  typeMatches,
  unnamedItems,
  expectedItems,
} from './spec.mjs';
import { recallArtifactsWithAi } from './ai-match.mjs';

export function deliverableKey(deliverable) {
  return String(deliverable?.path ?? '').replace(/\\/g, '/').toLowerCase();
}

/**
 * 精确匹配：basename 完全相等 + 类型匹配。
 * @returns {{matched: 'exact', confidence: 1, reason: string}|null}
 */
export function matchExact(deliverable, item) {
  const name = String(item?.name ?? '').trim();
  if (!name) return null;

  const base = normalizeForCompare(basenameOf(deliverable?.path));
  const expected = normalizeForCompare(basenameOf(name));
  const expectedNames = new Set([expected]);
  if (!/\.[a-z0-9]+$/i.test(expected)) {
    for (const ext of item.extensions || []) expectedNames.add(`${expected}${ext}`);
  }
  if (!expectedNames.has(base)) return null;
  if (!typeMatches(item, deliverable)) return null;
  return { matched: 'exact', confidence: 1, reason: '文件名与类型完全匹配' };
}

/**
 * 精确召回：每个带名预期取第一个未占用的完全匹配候选。
 */
export function recallExact(deliverables, spec) {
  const list = Array.isArray(deliverables) ? deliverables : [];
  const expected = expectedItems(spec);
  const usedPaths = new Set();
  const matches = [];

  for (const { item, expectedIndex } of expected) {
    for (const deliverable of list) {
      const key = deliverableKey(deliverable);
      if (usedPaths.has(key)) continue;
      const match = matchExact(deliverable, item);
      if (!match) continue;
      usedPaths.add(key);
      matches.push({ expectedIndex, item, deliverable, ...match });
      break;
    }
  }

  const matchedIndexes = new Set(matches.map((match) => match.expectedIndex));
  const unmatchedExpected = expected.filter((entry) => !matchedIndexes.has(entry.expectedIndex));
  return { matches, unmatchedExpected, usedPaths };
}

/**
 * 无名预期的类型兜底：同一类型只有一个无名预期时才匹配，避免同类型多文件串位。
 */
export function recallByType(deliverables, spec, usedPaths) {
  const list = Array.isArray(deliverables) ? deliverables : [];
  const used = usedPaths instanceof Set ? new Set(usedPaths) : new Set();
  const groups = new Map();

  for (const entry of unnamedItems(spec)) {
    const type = normalizeArtifactType(entry.item?.type);
    if (!groups.has(type)) groups.set(type, []);
    groups.get(type).push(entry);
  }

  const matches = [];
  for (const [type, entries] of groups) {
    if (entries.length !== 1) continue;
    const item = entries[0].item;
    if (type === 'other' && !(Array.isArray(item?.extensions) && item.extensions.length > 0)) continue;
    const deliverable = list.find((candidate) => (
      !used.has(deliverableKey(candidate)) && typeMatches(item, candidate)
    ));
    if (!deliverable) continue;
    used.add(deliverableKey(deliverable));
    matches.push({
      expectedIndex: entries[0].expectedIndex,
      item,
      deliverable,
      matched: 'type',
      confidence: 0.5,
      reason: `类型匹配（${type}）`,
    });
  }
  return { matches, usedPaths: used };
}

/**
 * 合并召回结果：按传入分组优先级保留，同一预期/同一路径只留一条。
 * 调用顺序应为 exact → ai → type。
 */
export function mergeMatches(...groups) {
  const byExpected = new Map();
  const byPath = new Set();

  for (const group of groups) {
    for (const match of Array.isArray(group) ? group : []) {
      if (!match?.deliverable) continue;
      const key = deliverableKey(match.deliverable);
      if (byExpected.has(match.expectedIndex) || byPath.has(key)) continue;
      byExpected.set(match.expectedIndex, match);
      byPath.add(key);
    }
  }

  return [...byExpected.values()].sort((a, b) => a.expectedIndex - b.expectedIndex);
}

function dedupeByPath(deliverables) {
  const seen = new Set();
  const result = [];
  for (const deliverable of deliverables) {
    const key = deliverableKey(deliverable);
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(deliverable);
  }
  return result;
}

/**
 * 选择最终产物列表。有规格时优先匹配结果；完全没匹配才回退到 presented/第一个。
 */
export function selectDeliverables({ deliverables, spec, matches }) {
  const list = Array.isArray(deliverables) ? deliverables : [];
  if (!spec) {
    return list.map((deliverable) => ({
      ...deliverable,
      matched: deliverable.source === 'presented' ? 'presented' : 'type',
    }));
  }

  const selected = (Array.isArray(matches) ? matches : []).map((match) => ({
    ...match.deliverable,
    matched: match.matched,
    confidence: match.confidence,
    expectedName: match.item?.name,
    matchReason: match.reason,
  }));
  const deduped = dedupeByPath(selected);
  if (deduped.length > 0) return deduped;

  const presented = list
    .filter((deliverable) => deliverable.source === 'presented')
    .map((deliverable) => ({ ...deliverable, matched: 'presented' }));
  if (presented.length > 0) return dedupeByPath(presented);
  return list.slice(0, 1).map((deliverable) => ({ ...deliverable, matched: 'presented' }));
}

/**
 * 完整召回：精确 → AI 补充 → 类型兜底 → 合并 → 选择。
 * @param {{deliverables?: object[], spec?: object, ai?: {enabled?: boolean, callModel?: Function, minConfidence?: number, signal?: AbortSignal, clarifications?: object|object[]}}} input
 */
export async function recallArtifacts({ deliverables, spec, ai } = {}) {
  const list = Array.isArray(deliverables) ? deliverables : [];
  const exact = recallExact(list, spec);
  const usedPaths = new Set(exact.usedPaths);

  let aiResult = { matches: [], rejected: [], error: null };
  if (ai && ai.enabled !== false && exact.unmatchedExpected.length > 0) {
    aiResult = await recallArtifactsWithAi({
      spec,
      expected: exact.unmatchedExpected,
      deliverables: list,
      usedPaths,
      callModel: ai?.callModel,
      minConfidence: ai?.minConfidence ?? 0.6,
      signal: ai?.signal,
      clarifications: ai?.clarifications,
    });
    for (const match of aiResult.matches) {
      usedPaths.add(deliverableKey(match.deliverable));
    }
  }

  const byType = recallByType(list, spec, usedPaths);
  const matches = mergeMatches(exact.matches, aiResult.matches, byType.matches);
  const selected = selectDeliverables({ deliverables: list, spec, matches });

  return {
    matches,
    selected,
    exactCount: exact.matches.length,
    aiCount: aiResult.matches.length,
    typeCount: byType.matches.length,
    aiError: aiResult.error,
    rejectedAiMatches: aiResult.rejected,
  };
}