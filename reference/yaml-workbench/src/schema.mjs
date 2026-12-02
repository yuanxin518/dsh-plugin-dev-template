import { existsSync, statSync } from 'node:fs';
import { dirname, isAbsolute, resolve } from 'node:path';

export const INPUT_TYPES = new Set([
  'text',
  'textarea',
  'number',
  'select',
  'boolean',
  'file',
  'files',
]);

export const PROCESS_KINDS = new Set(['prompt', 'skill']);
export const OUTPUT_FORMATS = new Set(['markdown', 'text', 'json', 'yaml']);
const ID_PATTERN = /^[a-z0-9][a-z0-9_-]{0,63}$/i;
const VAR_KEY_PATTERN = /^[a-zA-Z_][a-zA-Z0-9_]{0,63}$/;

function isPlainObject(v) {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

function asNonEmptyString(v, field, errors) {
  if (typeof v !== 'string' || !v.trim()) {
    errors.push(`${field} 必须是非空字符串`);
    return '';
  }
  return v.trim();
}

function asOptionalString(v, field, errors, fallback = '') {
  if (v === undefined || v === null) return fallback;
  if (typeof v !== 'string') {
    errors.push(`${field} 必须是字符串`);
    return fallback;
  }
  return v;
}

function normalizeInput(raw, index, seenKeys, errors) {
  const prefix = `inputs[${index}]`;
  if (!isPlainObject(raw)) {
    errors.push(`${prefix} 必须是对象`);
    return null;
  }
  const key = asNonEmptyString(raw.key, `${prefix}.key`, errors);
  if (key && !VAR_KEY_PATTERN.test(key)) {
    errors.push(`${prefix}.key "${key}" 只能包含字母、数字和下划线，且不能以数字开头`);
  }
  if (key && seenKeys.has(key)) {
    errors.push(`${prefix}.key "${key}" 重复定义`);
  }
  if (key) seenKeys.add(key);

  const label = asNonEmptyString(raw.label ?? key, `${prefix}.label`, errors);
  const type = typeof raw.type === 'string' ? raw.type.trim() : 'text';
  if (!INPUT_TYPES.has(type)) {
    errors.push(`${prefix}.type "${type}" 不支持，可选值：${[...INPUT_TYPES].join(', ')}`);
  }

  const required = raw.required === undefined ? false : Boolean(raw.required);
  const placeholder = asOptionalString(raw.placeholder, `${prefix}.placeholder`, errors, '');
  const description = asOptionalString(raw.description, `${prefix}.description`, errors, '');

  let rows = 4;
  if (raw.rows !== undefined) {
    if (!Number.isInteger(raw.rows) || raw.rows < 1 || raw.rows > 30) {
      errors.push(`${prefix}.rows 必须是 1~30 之间的整数`);
    } else {
      rows = raw.rows;
    }
  }

  let options = [];
  if (type === 'select') {
    if (!Array.isArray(raw.options) || raw.options.length === 0) {
      errors.push(`${prefix}.options 在 type=select 时必须是非空数组`);
    } else {
      options = raw.options.map((opt, optIdx) => {
        if (typeof opt === 'string' || typeof opt === 'number') {
          const val = String(opt);
          return { label: val, value: val };
        }
        if (isPlainObject(opt) && opt.value !== undefined) {
          const val = String(opt.value);
          const lbl = opt.label !== undefined ? String(opt.label) : val;
          return { label: lbl, value: val };
        }
        errors.push(`${prefix}.options[${optIdx}] 格式无效`);
        return { label: '', value: '' };
      });
    }
  }

  let defaultValue = raw.default;
  if (defaultValue === undefined || defaultValue === null) {
    if (type === 'boolean') defaultValue = false;
    else if (type === 'number') defaultValue = '';
    else if (type === 'select') defaultValue = options[0]?.value ?? '';
    else if (type === 'file' || type === 'files') defaultValue = [];
    else defaultValue = '';
  }

  return {
    key,
    label,
    type,
    required,
    placeholder,
    description,
    rows,
    options,
    default: defaultValue,
  };
}

function normalizeProcess(raw, baseDir, errors) {
  if (!isPlainObject(raw)) {
    errors.push('process 必须是对象');
    return null;
  }
  const kind = asNonEmptyString(raw.kind, 'process.kind', errors);
  if (kind && !PROCESS_KINDS.has(kind)) {
    errors.push(`process.kind "${kind}" 不支持，当前仅支持：${[...PROCESS_KINDS].join(', ')}`);
  }

  const showSteps = raw.showSteps === undefined ? true : Boolean(raw.showSteps);

  if (kind === 'prompt') {
    const p = raw.prompt;
    if (!isPlainObject(p)) {
      errors.push('process.prompt 在 kind=prompt 时必须是对象');
      return null;
    }
    const system = asOptionalString(p.system, 'process.prompt.system', errors, '');
    const template = asNonEmptyString(p.template, 'process.prompt.template', errors);
    const preset = asOptionalString(p.preset, 'process.prompt.preset', errors, '').trim();
    const allowTools = p.allowTools === undefined ? false : Boolean(p.allowTools);
    return {
      kind: 'prompt',
      showSteps,
      prompt: { system, template, preset, allowTools },
    };
  }

  if (kind === 'skill') {
    const s = raw.skill;
    if (!isPlainObject(s)) {
      errors.push('process.skill 在 kind=skill 时必须是对象');
      return null;
    }
    const mode = typeof s.mode === 'string' && s.mode.trim() ? s.mode.trim() : (s.path ? 'local' : 'installed');
    if (mode !== 'local' && mode !== 'installed') {
      errors.push(`process.skill.mode "${mode}" 无效，必须为 local 或 installed`);
    }
    const instruction = asNonEmptyString(s.instruction ?? s.template, 'process.skill.instruction', errors);
    const preset = asOptionalString(s.preset, 'process.skill.preset', errors, '').trim();
    const workspace = asOptionalString(s.workspace, 'process.skill.workspace', errors, '').trim();

    let resolvedPath = '';
    let skillFile = '';
    let name = asOptionalString(s.name, 'process.skill.name', errors, '').trim();

    if (mode === 'local') {
      const rawPath = asNonEmptyString(s.path, 'process.skill.path', errors);
      if (rawPath && baseDir) {
        resolvedPath = isAbsolute(rawPath) ? resolve(rawPath) : resolve(baseDir, rawPath);
        const candidateSkillMd = resolvedPath.toLowerCase().endsWith('skill.md')
          ? resolvedPath
          : resolve(resolvedPath, 'SKILL.md');
        if (!existsSync(candidateSkillMd) || !statSync(candidateSkillMd).isFile()) {
          errors.push(`process.skill.path 未找到 SKILL.md：${candidateSkillMd}`);
        } else {
          skillFile = candidateSkillMd;
        }
      }
    } else if (mode === 'installed' && !name) {
      errors.push('process.skill.name 在 mode=installed 时不能为空');
    }

    return {
      kind: 'skill',
      showSteps,
      skill: {
        mode,
        path: resolvedPath,
        skillFile,
        name,
        instruction,
        preset,
        workspace,
      },
    };
  }

  return null;
}

function normalizeOutput(raw, errors) {
  if (raw === undefined || raw === null) {
    return { format: 'markdown', schemaHints: '', saveDeliverables: true };
  }
  if (!isPlainObject(raw)) {
    errors.push('output 必须是对象');
    return { format: 'markdown', schemaHints: '', saveDeliverables: true };
  }
  const format = typeof raw.format === 'string' && raw.format.trim() ? raw.format.trim().toLowerCase() : 'markdown';
  if (!OUTPUT_FORMATS.has(format)) {
    errors.push(`output.format "${format}" 不支持，可选值：${[...OUTPUT_FORMATS].join(', ')}`);
  }
  const schemaHints = asOptionalString(raw.schemaHints, 'output.schemaHints', errors, '');
  const saveDeliverables = raw.saveDeliverables === undefined ? true : Boolean(raw.saveDeliverables);
  return { format, schemaHints, saveDeliverables };
}

/**
 * Validate and normalize a parsed YAML object into a FeatureDefinition.
 * Returns { ok: true, feature } or { ok: false, errors: string[] }.
 */
export function validateFeature(raw, sourcePath = '') {
  const errors = [];
  if (!isPlainObject(raw)) {
    return { ok: false, errors: ['根节点必须是 YAML 对象（Mapping）'] };
  }

  const version = raw.version ?? 1;
  if (version !== 1) {
    errors.push(`不支持的 version: ${String(version)}，当前规范仅支持 version: 1`);
  }

  const id = asNonEmptyString(raw.id, 'id', errors);
  if (id && !ID_PATTERN.test(id)) {
    errors.push(`id "${id}" 格式无效，请使用字母、数字、连字符或下划线`);
  }

  const name = asNonEmptyString(raw.name, 'name', errors);
  const category = asOptionalString(raw.category, 'category', errors, '通用').trim() || '通用';
  const description = asOptionalString(raw.description, 'description', errors, '').trim();
  const icon = asOptionalString(raw.icon, 'icon', errors, 'sparkles').trim() || 'sparkles';

  const rawInputs = raw.inputs === undefined ? [] : raw.inputs;
  const inputs = [];
  const seenKeys = new Set();
  if (!Array.isArray(rawInputs)) {
    errors.push('inputs 必须是数组');
  } else {
    rawInputs.forEach((item, idx) => {
      const normalized = normalizeInput(item, idx, seenKeys, errors);
      if (normalized) inputs.push(normalized);
    });
  }

  const baseDir = sourcePath ? dirname(sourcePath) : '';
  const processDef = normalizeProcess(raw.process, baseDir, errors);
  const outputDef = normalizeOutput(raw.output, errors);

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    feature: {
      version: 1,
      id,
      name,
      category,
      description,
      icon,
      sourcePath,
      baseDir,
      inputs,
      process: processDef,
      output: outputDef,
    },
  };
}

/**
 * Render `{{var}}` placeholders using input values.
 */
export function renderTemplate(template, values = {}) {
  if (typeof template !== 'string') return '';
  return template.replace(/\{\{\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*\}\}/g, (_, key) => {
    const val = values[key];
    if (val === undefined || val === null) return '';
    if (Array.isArray(val)) {
      return val.map(item => (typeof item === 'string' ? item : item?.name || item?.path || JSON.stringify(item))).join(', ');
    }
    if (typeof val === 'boolean') return val ? '是' : '否';
    return String(val);
  });
}
