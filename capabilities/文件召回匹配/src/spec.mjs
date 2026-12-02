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

function asArray(value) {
  if (Array.isArray(value)) return value;
  if (value === null || value === undefined || value === '') return [];
  return [value];
}

function normalizeClarification(raw, index = 0) {
  if (!raw || typeof raw !== 'object') return null;
  const options = asArray(raw.options)
    .map((option, optionIndex) => {
      if (typeof option === 'string') {
        const label = option.trim();
        return label ? { id: `o${optionIndex + 1}`, label } : null;
      }
      const label = String(option?.label ?? option?.value ?? option?.name ?? '').trim();
      if (!label) return null;
      return {
        id: String(option?.id ?? option?.value ?? `o${optionIndex + 1}`),
        label,
        description: String(option?.description ?? '').trim(),
      };
    })
    .filter(Boolean);
  const selected = asArray(raw.selected ?? raw.selection ?? raw.answer ?? raw.value)
    .map((value) => (typeof value === 'string'
      ? value.trim()
      : String(value?.label ?? value?.value ?? value?.name ?? '').trim()))
    .filter(Boolean);
  const supplement = String(raw.supplement ?? raw.custom ?? raw.text ?? raw.textAnswer ?? raw.note ?? '').trim();
  const question = String(raw.question ?? raw.title ?? raw.prompt ?? '').trim();
  const header = String(raw.header ?? '').trim();
  if (!question && !header && options.length === 0 && selected.length === 0 && !supplement) return null;
  return {
    id: String(raw.id ?? raw.questionId ?? `q${index + 1}`),
    header,
    question,
    options,
    selected: [...new Set(selected)],
    supplement,
  };
}

/**
 * 兼容“先选项、后补充内容”的对话答复。
 * 支持两种输入：
 * - `{ questions, answers }`：DSH / yaml-workbench 的提问与答复结构；
 * - 直接传 `[{ question, options, selected, custom }]`。
 */
export function normalizeClarifications(input) {
  if (!input) return [];
  if (Array.isArray(input)) {
    return input.map((item, index) => normalizeClarification(item, index)).filter(Boolean);
  }
  if (typeof input !== 'object') return [];
  if (Array.isArray(input.questions) || Array.isArray(input.answers)) {
    const questions = Array.isArray(input.questions) ? input.questions : [];
    const answers = Array.isArray(input.answers) ? input.answers : [];
    const answerById = new Map(answers.map((answer) => [
      String(answer?.id ?? answer?.questionId ?? ''),
      answer,
    ]));
    return questions
      .map((question, index) => {
        const answer = answerById.get(String(question?.id ?? '')) || answers[index] || {};
        return normalizeClarification({
          ...question,
          selected: answer.selected ?? answer.selection ?? answer.answer ?? question.selected,
          custom: answer.custom ?? answer.supplement ?? answer.text ?? question.custom,
        }, index);
      })
      .filter(Boolean);
  }
  return [normalizeClarification(input, 0)].filter(Boolean);
}

/** 把原始任务与对话澄清拼成一段可读文本，供规格推断/日志使用。 */
export function composeTaskText({ prompt = '', clarifications } = {}) {
  const blocks = [];
  const text = String(prompt ?? '').trim();
  if (text) blocks.push(`原始任务：\n${text}`);

  const list = normalizeClarifications(clarifications);
  if (list.length > 0) {
    const lines = ['对话澄清（选项 + 补充）：'];
    list.forEach((entry, index) => {
      const title = [entry.header, entry.question].filter(Boolean).join(' · ') || `确认项 ${index + 1}`;
      lines.push(`${index + 1}. ${title}`);
      if (entry.options.length > 0) {
        lines.push(`   可选：${entry.options.map((option) => option.label).join(' / ')}`);
      }
      if (entry.selected.length > 0) {
        lines.push(`   选择：${entry.selected.join('、')}`);
      }
      if (entry.supplement) {
        lines.push(`   补充：${entry.supplement}`);
      }
    });
    blocks.push(lines.join('\n'));
  }

  return blocks.join('\n\n');
}

const FILE_EXT_RE = /\.(?:docx?|xlsx?|pptx?|pdf|md|markdown|html?|txt|png|jpe?g|webp|svg|csv|json|ya?ml|js|mjs|cjs|ts|tsx|jsx|py|go|ps1|sh)\b/i;
const BARE_FILE_RE = /(?:^|[\s，。；、：:（("'`])([^\s，。；、：:（）()"'`<>]+?\.[a-z0-9]{1,8})/giu;

function cleanMention(raw) {
  let name = String(raw ?? '').replace(/^[\s"'`]+|[\s"'`]+$/g, '').trim();
  name = name.replace(/\\/g, '/').split('/').pop()?.trim() ?? '';
  const lead = /^(?:再|另外|还要|还需|需要|请|帮我|生成|输出|补充|添加|以及|和|与|并且|并|另|外|一份|一个|加(?=一份|一个|个|份)|补(?=一份|一个|个|份))+/u;
  let previous;
  do {
    previous = name;
    name = name.replace(lead, '').trim();
  } while (name !== previous);
  return name;
}

/** 从补充内容中提取明确写出的文件名（保守：只认带已知扩展名的）。 */
export function extractFileMentions(text) {
  const source = String(text ?? '');
  const found = [];
  const seen = new Set();
  for (const match of source.matchAll(BARE_FILE_RE)) {
    const name = cleanMention(match[1]);
    if (!name || !FILE_EXT_RE.test(name)) continue;
    const key = normalizeForCompare(name);
    if (seen.has(key)) continue;
    seen.add(key);
    const type = classifyFileType(name);
    const ext = extensionOf(name);
    found.push({
      name,
      type,
      extensions: ext ? [ext] : [...(DEFAULT_EXTENSIONS[type] || [])],
    });
  }
  return found;
}

/**
 * 把“选项 + 补充内容”并入产物规格：
 * - 产物/格式/类型类问题的选项会更新 spec.type；
 * - 补充内容会写入 description，并提取其中明确写出的文件名加入 items。
 */
export function applyClarifications(spec, clarifications) {
  const list = normalizeClarifications(clarifications);
  if (list.length === 0) return spec;

  const base = spec && typeof spec === 'object' ? spec : inferArtifactSpecFromText('');
  const next = {
    ...base,
    type: normalizeArtifactType(base.type),
    extensions: [...(base.extensions || [])],
    items: (Array.isArray(base.items) ? base.items : []).map((item) => ({ ...item })),
    source: 'human',
  };
  const notes = [];

  function addMention(mention, sourceText) {
    const exists = next.items.some((item) => (
      normalizeForCompare(item?.name) === normalizeForCompare(mention.name)
    ));
    if (exists) return;
    next.items.push({
      name: mention.name,
      type: mention.type,
      extensions: mention.extensions,
      description: `来自对话补充：${sourceText}`.slice(0, 200),
      required: true,
    });
  }

  for (const entry of list) {
    const questionText = `${entry.header} ${entry.question}`;
    const isArtifactQuestion = /产物|格式|类型|文件|交付|输出|附件/.test(questionText);

    if (isArtifactQuestion) {
      for (const label of entry.selected) {
        const type = normalizeArtifactType(label);
        if (type !== 'other' && ARTIFACT_TYPES.includes(type)) {
          next.type = type;
          next.extensions = [...(DEFAULT_EXTENSIONS[type] || [])];
          break;
        }
      }
    } else if (entry.selected.length > 0) {
      notes.push(`已选：${entry.selected.join('、')}`);
    }

    for (const label of entry.selected) {
      for (const mention of extractFileMentions(label)) addMention(mention, label);
    }

    if (entry.supplement) {
      notes.push(entry.supplement);
      for (const mention of extractFileMentions(entry.supplement)) {
        addMention(mention, entry.supplement);
      }
    }
  }

  if (notes.length > 0) {
    const addition = notes.filter((note) => !String(next.description ?? '').includes(note));
    if (addition.length > 0) {
      next.description = [next.description, `补充要求：${addition.join('；')}`]
        .filter(Boolean)
        .join('\n');
    }
  }

  return next;
}

/**
 * 归一化预期产物规格。
 * @param {object|null|undefined} rawSpec
 * @param {{prompt?: string, clarifications?: object|object[], source?: 'ai'|'human'}} [options]
 */
export function normalizeArtifactSpec(rawSpec, options = {}) {
  const clarifications = normalizeClarifications(options.clarifications);
  const prompt = clarifications.length > 0
    ? composeTaskText({ prompt: options.prompt, clarifications })
    : String(options.prompt ?? '');
  const fallback = inferArtifactSpecFromText(prompt);
  const source = rawSpec?.source === 'human' ? 'human' : (options.source === 'human' ? 'human' : 'ai');

  if (!rawSpec || typeof rawSpec !== 'object' || Array.isArray(rawSpec)) {
    const base = { ...fallback, source };
    return clarifications.length > 0 ? applyClarifications(base, clarifications) : base;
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

  const result = { type, extensions, description, items, source };
  return clarifications.length > 0 ? applyClarifications(result, clarifications) : result;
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