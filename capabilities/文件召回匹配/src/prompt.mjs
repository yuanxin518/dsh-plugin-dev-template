import { normalizeArtifactType } from './spec.mjs';

function extensionText(extensions) {
  return Array.isArray(extensions) && extensions.length > 0 ? extensions.join(', ') : '不限';
}

function itemTypeText(item) {
  const type = normalizeArtifactType(item?.type);
  return `${type}${Array.isArray(item?.extensions) && item.extensions.length ? `（${item.extensions.join(', ')}）` : ''}`;
}

/**
 * 生成前注入任务提示词：把预期文件名、类型、内容要求写成硬约束。
 * @param {object|null} spec 归一化后的 artifactSpec
 * @param {{presentTool?: boolean}} [options]
 */
export function buildGenerationPrompt(spec, options = {}) {
  const presentTool = options.presentTool !== false;
  if (!spec) {
    return presentTool
      ? '交付规范：生成实际文件产物后，结束前必须调用 `present` 工具声明输出文件路径，并在总结中附带文件真实路径。'
      : '交付规范：生成实际文件产物后，结束前必须声明输出文件路径，并在总结中附带文件真实路径。';
  }

  const items = Array.isArray(spec.items) ? spec.items : [];
  const named = items.filter((item) => String(item?.name ?? '').trim());
  const unnamed = items.filter((item) => !String(item?.name ?? '').trim());

  const lines = [
    '预期输出产物要求（必须严格满足）：',
    `- 产物类型：\`${normalizeArtifactType(spec.type)}\`（允许扩展名：${extensionText(spec.extensions)}）`,
    `- 内容要求：${String(spec.description ?? '').trim() || '按任务要求生成完整、可用的产物'}`,
  ];

  if (named.length > 0) {
    lines.push('- 预期文件清单（最终文件名必须与以下名称完全一致，含扩展名；不要生成清单之外的文件）：');
    named.forEach((item, index) => {
      lines.push(`  ${index + 1}. ${item.name} —— ${item.description || '按内容要求生成'}`);
    });
  }

  if (unnamed.length > 0) {
    lines.push('- 分项要求（不限定文件名，但类型必须一致）：');
    unnamed.forEach((item, index) => {
      lines.push(`  ${index + 1}. [${itemTypeText(item)}] ${item.description || '按内容要求生成'}`);
    });
  }

  lines.push('- 命名规则：文件名逐字一致；不要加日期前缀、序号、版本号或“最终版”等额外词；大小写不敏感。');
  lines.push(presentTool
    ? '- 交付规范：生成真实文件后，必须调用 `present` 工具声明输出文件，并在总结中附带文件真实路径。'
    : '- 交付规范：生成真实文件后，必须声明输出文件路径，并在总结中附带文件真实路径。');

  return lines.join('\n');
}

/**
 * 最终校验失败后，生成可直接发回会话的补齐提示。
 * @param {object|null} spec
 * @param {Array<{name?: string, type?: string, description?: string}>} missing
 * @param {{presentTool?: boolean}} [options]
 */
export function buildRepairPrompt(spec, missing, options = {}) {
  const presentTool = options.presentTool !== false;
  const list = (Array.isArray(missing) ? missing : []).filter(Boolean);
  if (list.length === 0) return '';

  const names = list.map((item, index) => {
    const name = String(item.name ?? '').trim() || `（第 ${index + 1} 项）`;
    const description = String(item.description ?? '').trim();
    return `  ${index + 1}. ${name}${description ? ` —— ${description}` : ''}`;
  });

  return [
    '[文件召回匹配] 最终校验未通过',
    `原因：缺少 ${list.length} 项预期产物：${list.map((item, index) => String(item.name ?? '').trim() || `第 ${index + 1} 项`).join('、')}`,
    '请补齐以下文件（文件名必须完全一致，含扩展名）：',
    ...names,
    presentTool
      ? '补齐后再次调用 `present` 工具声明全部最终产物文件。'
      : '补齐后再次声明全部最终产物文件。',
  ].join('\n');
}

/** 规格摘要，便于日志/台账展示。 */
export function formatSpecSummary(spec) {
  if (!spec) return '（未定义预期产物）';
  const items = Array.isArray(spec.items) ? spec.items : [];
  const named = items.filter((item) => String(item?.name ?? '').trim());
  return `${normalizeArtifactType(spec.type)}${spec.extensions?.length ? ` (${spec.extensions.join(', ')})` : ''}${named.length ? `，${named.length} 个带名文件` : ''}`;
}