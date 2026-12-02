/**
 * 预期产物规格的归一化与类型判定。
 * 纯函数，不依赖 DSH / 文件系统。
 */

export const ARTIFACT_TYPES = Object.freeze([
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
]);

export const DEFAULT_EXTENSIONS = Object.freeze({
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
});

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

/** 大小写/全半角无关的比较键。 */
export function normalizeForCompare(value) {
  return String(value ?? '').normalize('NFC').trim().toLowerCase();
}

/** 取路径 basename，统一按 `/` 处理，保留原大小写。 */
export function basenameOf(filePath) {
  const normalized = String(filePath ?? '').replace(/\\/g, '/');
  return normalized.slice(normalized.lastIndexOf('/') + 1);
}

/** 取小写扩展名（含前导点）；没有扩展名返回空串。 */
export function extensionOf(filePath) {
  const base = basenameOf(filePath);
  const dot = base.lastIndexOf('.');
  if (dot <= 0 || dot === base.length - 1) return '';
  return base.slice(dot).toLowerCase();
}

/** 按扩展名推断产物类型。 */
export function classifyFileType(filePath) {
  const ext = extensionOf(filePath).replace(/^\./, '');
  return EXT_TO_TYPE.get(ext) || 'other';
}

/** 把中文/别名/大小写写法归一化到 ARTIFACT_TYPES。 */
export function normalizeArtifactType(rawType) {
  const value = String(rawType ?? '').trim().toLowerCase();
  if (ARTIFACT_TYPES.includes(value)) return value;
  if (/word|docx?/.test(value)) return 'word';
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

/** 扩展名数组归一化：去空、小写、补点、去重；为空时按类型回退。 */
export function normalizeExtensions(rawExtensions, type, { fallback = true } = {}) {
  const list = Array.isArray(rawExtensions) ? rawExtensions : [];
  const normalized = [...new Set(
    list
      .map((value) => String(value ?? '').trim().toLowerCase())
      .filter(Boolean)
      .map((value) => (value.startsWith('.') ? value : `.${value}`))
      .filter((value) => /^\.[a-z0-9]+$/.test(value)),
  )];
  if (normalized.length > 0) return normalized;
  return fallback ? [...(DEFAULT_EXTENSIONS[type] || [])] : [];
}

/**
 * 预期文件名归一化：
 * - 只保留 basename；
 * - 去掉包裹引号；
 * - 没有扩展名且类型只有一个默认扩展名时自动补齐。
 */
export function normalizeFileName(rawName, extensions = []) {
  let name = String(rawName ?? '').trim().replace(/^["'`]+|["'`]+$/g, '').trim();
  name = name.replace(/\\/g, '/').split('/').pop()?.trim() ?? '';
  if (!name) return '';
  const dot = name.lastIndexOf('.');
  if (dot <= 0 && extensions.length === 1) {
    name += extensions[0];
  }
  return name;
}

/** 从任务文本粗推断产物类型；仅作为没给规格时的兜底。 */
export function inferArtifactSpecFromText(text) {
  const source = String(text ?? '').trim();
  let type = 'markdown';
  if (/word|docx/i.test(source)) type = 'word';
  else if (/excel|xlsx|表格/i.test(source)) type = 'excel';
  else if (/ppt|pptx|幻灯片|演示稿|演示文稿/i.test(source)) type = 'ppt';
  else if (/pdf/i.test(source)) type = 'pdf';
  else if (/html|网页/i.test(source)) type = 'html';
  else if (/代码|插件|脚本|开发|实现|bug/i.test(source)) type = 'code';
  else if (/图片|image|png|jpg/i.test(source)) type = 'image';
  else if (/报告|文档|总结|整理|说明/i.test(source)) type = 'markdown';
  else type = 'other';

  const description = source
    ? `依据任务要求生成 ${type === 'other' ? '对应格式' : type} 产物（${source.slice(0, 80)}）`
    : '生成对应产物文件，并使用宿主约定的方式声明输出路径';

  return {
    type,
    extensions: [...(DEFAULT_EXTENSIONS[type] || [])],
    description,
    items: [],
    source: 'ai',
  };
}

/**
 * 归一化预期产物规格。
 * @param {object|null|undefined} rawSpec
 * @param {{prompt?: string, source?: 'ai'|'human'}} [options]
 */
export function normalizeArtifactSpec(rawSpec, options = {}) {
  const prompt = String(options.prompt ?? '');
  const fallback = inferArtifactSpecFromText(prompt);
  const source = rawSpec?.source === 'human' ? 'human' : (options.source === 'human' ? 'human' : 'ai');

  if (!rawSpec || typeof rawSpec !== 'object' || Array.isArray(rawSpec)) {
    return { ...fallback, source };
  }

  const firstItem = Array.isArray(rawSpec.items)
    ? rawSpec.items.find((item) => item?.type || String(item?.name ?? '').trim())
    : null;
  const firstItemType = firstItem?.type || (firstItem?.name ? classifyFileType(firstItem.name) : '');
  const type = normalizeArtifactType(rawSpec.type || firstItemType || fallback.type);
  const extensions = normalizeExtensions(rawSpec.extensions, type);
  const description = String(rawSpec.description ?? '').trim() || fallback.description;

  const items = (Array.isArray(rawSpec.items) ? rawSpec.items : [])
    .filter((item) => item && typeof item === 'object')
    .map((item) => {
      const rawName = String(item.name ?? '').trim();
      const itemType = normalizeArtifactType(
        item.type || (rawName ? classifyFileType(rawName) : 'other'),
      );
      const itemExtensions = normalizeExtensions(
        item.extensions,
        itemType,
        { fallback: itemType !== 'other' },
      );
      const name = normalizeFileName(rawName, itemExtensions);
      const itemDescription = String(item.description ?? '').trim()
        || (name ? `预期产物文件：${name}` : '预期产物');
      if (!name && !itemDescription) return null;
      return {
        ...(name ? { name } : {}),
        type: itemType,
        extensions: itemExtensions,
        description: itemDescription,
        required: item.required !== false,
      };
    })
    .filter(Boolean);

  return { type, extensions, description, items, source };
}

/** 带文件名的预期项，保留原 spec.items 下标。 */
export function expectedItems(spec) {
  return (Array.isArray(spec?.items) ? spec.items : [])
    .map((item, expectedIndex) => ({ item, expectedIndex }))
    .filter(({ item }) => String(item?.name ?? '').trim());
}

/** 没有文件名的预期项，保留原下标。 */
export function unnamedItems(spec) {
  return (Array.isArray(spec?.items) ? spec.items : [])
    .map((item, expectedIndex) => ({ item, expectedIndex }))
    .filter(({ item }) => !String(item?.name ?? '').trim());
}

/**
 * 候选文件名是否“至少包含”预期文件名主干。
 * 精确匹配要求完全相等；AI 匹配用这个宽松规则。
 */
export function nameContainsExpected(candidateName, expectedName) {
  const candidate = normalizeForCompare(basenameOf(candidateName));
  const expected = normalizeForCompare(basenameOf(expectedName));
  if (!candidate || !expected) return false;
  if (candidate === expected) return true;
  const stem = expected.replace(/\.[a-z0-9]+$/i, '');
  return Boolean(stem) && candidate.includes(stem);
}

/** 候选文件类型是否满足预期项。 */
export function typeMatches(item, deliverable) {
  const itemType = normalizeArtifactType(item?.type);
  const extensions = Array.isArray(item?.extensions) ? item.extensions : [];
  const inferred = classifyFileType(deliverable?.path);
  // 扩展名能判定时以扩展名为准，避免宿主传入错误的 fileType 把类型校验放过去。
  const fileType = normalizeArtifactType(inferred !== 'other' ? inferred : (deliverable?.fileType || inferred));
  const ext = extensionOf(deliverable?.path);

  if (itemType && itemType !== 'other') {
    if (fileType === itemType) return true;
    return extensions.includes(ext);
  }
  if (extensions.length > 0) return extensions.includes(ext);
  return true;
}