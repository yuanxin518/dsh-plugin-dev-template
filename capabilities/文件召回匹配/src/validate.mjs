import { basenameOf, normalizeArtifactType, normalizeForCompare, typeMatches } from './spec.mjs';

function sameBasename(a, b) {
  return normalizeForCompare(basenameOf(a)) === normalizeForCompare(basenameOf(b));
}

/**
 * 最终校验：带名预期按“名称 + 类型”校验；无名预期按类型校验。
 * @param {object|null} spec
 * @param {object[]} selected 召回后的产物列表
 */
export function validateArtifacts(spec, selected) {
  const items = Array.isArray(spec?.items) ? spec.items : [];
  const list = Array.isArray(selected) ? selected : [];

  if (items.length === 0) {
    return {
      passed: true,
      expected: [],
      missing: [],
      optionalMissing: [],
      report: '未定义预期产物清单，跳过校验。',
    };
  }

  const expected = items.map((item, expectedIndex) => {
    const name = String(item?.name ?? '').trim();
    const required = item?.required !== false;

    if (name) {
      const nameHit = list.find((deliverable) => sameBasename(deliverable?.path, name));
      const exactHit = list.find((deliverable) => (
        sameBasename(deliverable?.path, name) && typeMatches(item, deliverable)
      ));
      return {
        expectedIndex,
        name,
        type: item.type,
        description: item.description,
        required,
        found: Boolean(exactHit),
        path: exactHit?.path || '',
        reason: exactHit ? 'name_and_type' : (nameHit ? 'type_mismatch' : 'missing'),
      };
    }

    const looseOther = normalizeArtifactType(item?.type) === 'other'
      && !(Array.isArray(item?.extensions) && item.extensions.length > 0);
    const typeHit = looseOther ? undefined : list.find((deliverable) => typeMatches(item, deliverable));
    return {
      expectedIndex,
      name: '',
      type: item.type,
      description: item.description,
      required,
      found: Boolean(typeHit),
      path: typeHit?.path || '',
      reason: typeHit ? 'type' : 'missing',
    };
  });

  const missing = expected.filter((entry) => !entry.found && entry.required);
  const optionalMissing = expected.filter((entry) => !entry.found && !entry.required);
  const foundCount = expected.filter((entry) => entry.found).length;

  return {
    passed: missing.length === 0,
    expected,
    missing,
    optionalMissing,
    report: missing.length === 0
      ? `全部 ${foundCount} 项预期产物均匹配。`
      : `缺少或类型不符 ${missing.length} 项预期产物：${missing.map((entry) => entry.name || `${entry.type} 类型文件`).join('、')}`,
  };
}

/** 只取需要补齐的项，供 buildRepairPrompt 使用。 */
export function missingArtifacts(result) {
  return Array.isArray(result?.missing) ? result.missing : [];
}