import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, isAbsolute, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ARTIFACT_TYPES,
  classifySessionPhase,
  extractDeliverablesFromEvents,
  extractText,
  filterDeliverablesBySpec,
  normalizeArtifactSpec,
  parseJsonFromLlm,
  readLatestTurnOutcome,
  readTurnOutcome,
} from './helpers.mjs';
import { parseYaml } from './yaml.mjs';

const PLUGIN_DIR = dirname(fileURLToPath(import.meta.url));
const UI_SCHEMA_PATH = join(PLUGIN_DIR, 'ui.schema.yaml');
const DEFAULT_DATA_ROOT = 'C:\\.global_agent_proxy';
const API_ROUTE = '/api/global-issue-agent/v1';
const DOMAIN_NAME = 'global_issue_agent';
const ACTIVE_STATUSES = new Set(['analyzing', 'dispatched', 'running']);

function loadHostPackage(name) {
  const roots = [
    process.env.DSH_INSTALL_DIR,
    process.resourcesPath && join(process.resourcesPath, 'app.asar', 'dsh'),
  ];
  for (const root of roots.filter(Boolean)) {
    const load = createRequire(join(root, 'package.json'));
    try {
      const entry = load.resolve(name);
      return load(entry);
    } catch {
      continue;
    }
  }
  return createRequire(import.meta.url)(name);
}

function getProjectAgentsMd(issue) {
  const wsTitle = issue.selectedWorkspace?.title || '待指定工作区';
  const wsPath = issue.selectedWorkspace?.path || '默认目录';
  return [
    `# AGENTS.md · 立项全局规范 (${issue.id})`,
    '',
    `> 本立项由 \`@local/dsh-global-issue-agent\` 创建并维护，用于约束对目标工作区「${wsTitle}」（${wsPath}）的全局规范与后续推进。`,
    '',
    '## 1. 目录职责',
    '',
    '- `AGENTS.md`：本立项对应工作区的全局规范约束（所有AI代理与工具动手前必读）。',
    '- `notes/`：记录该立项的迭代记录与阶段总结（所有文件按 `YYYYMMDD_xxxxx` 命名）。',
    '- `docs/`：记录某个模块的详细说明与设计文档（所有文件按 `YYYYMMDD_xxxxx` 命名）。',
    '- `issue/`：记录后续对该工作区进行推进时的具体内容与台账（所有文件按 `YYYYMMDD_xxxxx` 命名）。',
    '- `develop/`：如果要对工作区进行代码开发、脚本编写或除上述文档/台账/笔记文件夹之外的其他内容处理，**必须统一在根目录创建 `develop/` 文件夹并在其中处理**，禁止散落在立项根目录。',
    '',
    '## 2. 命名与操作铁律',
    '',
    '1. 所有新增文档、迭代记录、推进内容文件均须按 `YYYYMMDD_xxxxx`（例如 `20261201_xxxxx.md`）格式命名。',
    '2. 任何代码开发、实验性产物、脚本或非文档类处理，一律放入根目录 `develop/` 中，保持根目录整洁（仅保留 `AGENTS.md`、`notes/`、`docs/`、`issue/`、`develop/`）。',
    '',
  ].join('\n');
}

function getRootAgentsMd() {
  return [
    '# AGENTS.md · 全局任务代理根目录',
    '',
    '> 本目录（`C:\\.global_agent_proxy`）用于管理所有已立项的全局任务目录。',
    '',
    '- 每个确定立项（已分发或人工确认推进）的任务，都会在此目录下创建一个独立的立项文件夹（按 `YYYYMMDD_xxxxx` 命名）。',
    '- 每个立项文件夹内包含：`AGENTS.md`、`notes/`、`docs/`、`issue/`；如需代码开发或文件夹之外的其他处理，在立项根目录创建 `develop/` 文件夹执行。',
    '',
  ].join('\n');
}

async function ensureRootDir(rootDir) {
  await mkdir(rootDir, { recursive: true });
  const rootAgents = join(rootDir, 'AGENTS.md');
  if (!existsSync(rootAgents)) {
    await writeFile(rootAgents, getRootAgentsMd(), 'utf8');
  }
}

function dateStampOf(isoString) {
  return String(isoString || new Date().toISOString()).slice(0, 10).replace(/-/g, '');
}

function sanitizeFilePart(text) {
  return String(text || 'issue')
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    .replace(/\s+/g, '_')
    .slice(0, 32) || 'issue';
}

function getProjectDirName(issue) {
  const dateStr = dateStampOf(issue.createdAt);
  const shortId = String(issue.id || '').split('-').pop() || '000000';
  return `${dateStr}_${sanitizeFilePart(issue.title)}_${shortId}`;
}

async function ensureProjectFolders(projectDir, issue) {
  await mkdir(projectDir, { recursive: true });
  await mkdir(join(projectDir, 'notes'), { recursive: true });
  await mkdir(join(projectDir, 'docs'), { recursive: true });
  await mkdir(join(projectDir, 'issue'), { recursive: true });
  const agentsPath = join(projectDir, 'AGENTS.md');
  if (!existsSync(agentsPath)) {
    await writeFile(agentsPath, getProjectAgentsMd(issue), 'utf8');
  }
}

function formatArtifactSpecLines(spec) {
  if (!spec) return [];
  const exts = spec.extensions?.length ? ` (${spec.extensions.join(', ')})` : '';
  const lines = [
    `- 产物类型：\`${spec.type}\`${exts}`,
    `- 产物描述：${spec.description}`,
  ];
  if (spec.items?.length) {
    lines.push('- 分项清单：');
    for (const item of spec.items) {
      const iExts = item.extensions?.length ? ` (${item.extensions.join(', ')})` : '';
      lines.push(`  - [${item.type}${iExts}] ${item.description}`);
    }
  }
  return lines;
}

async function writeIssueArtifacts(rootDir, issue) {
  await ensureRootDir(rootDir);

  const isEstablished = Boolean(
    issue.projectDir ||
    issue.selectedWorkspace ||
    ['dispatched', 'running', 'completed'].includes(issue.status),
  );
  if (!isEstablished) {
    return issue.files;
  }

  const projectDir = issue.projectDir || join(rootDir, getProjectDirName(issue));
  await ensureProjectFolders(projectDir, issue);

  const dateStr = dateStampOf(issue.createdAt);
  const slug = `${dateStr}_${sanitizeFilePart(issue.title)}`;
  const issueJsonPath = join(projectDir, 'issue', `${slug}_推进内容.json`);
  const issueMdPath = join(projectDir, 'issue', `${slug}_推进内容.md`);
  const noteMdPath = join(projectDir, 'notes', `${slug}_迭代记录.md`);
  const docMdPath = join(projectDir, 'docs', `${slug}_模块说明.md`);

  await writeFile(issueJsonPath, JSON.stringify({ ...issue, projectDir }, null, 2), 'utf8');

  const issueMdLines = [
    `# ${dateStr} · 推进内容：${issue.title}`,
    '',
    `- 问题单 ID：\`${issue.id}\``,
    `- 当前状态：\`${issue.status}\``,
    `- 目标工作区：${issue.selectedWorkspace ? `${issue.selectedWorkspace.title} (${issue.selectedWorkspace.path})` : 'DSH 默认目录'}`,
    `- 原生会话 ID：${issue.sessionId || '尚未生成'}`,
    '',
    '## 推进需求原文',
    '',
    issue.prompt,
    '',
    ...(issue.artifactSpec ? ['## 预期产物规格', '', ...formatArtifactSpecLines(issue.artifactSpec), ''] : []),
    '## 分发依据',
    '',
    issue.decisionReason || '（暂无）',
    '',
    ...(issue.deliverables?.length
      ? [
          '## 输出产物清单',
          '',
          ...issue.deliverables.map((d) => `- \`${d.path}\` [${d.fileType || 'other'} · ${d.source}]${d.description ? `：${d.description}` : ''}`),
          '',
        ]
      : []),
    ...(issue.summary ? ['## 首轮推进结果摘要', '', issue.summary, ''] : []),
    ...(issue.error ? ['## 异常信息', '', issue.error, ''] : []),
  ];
  await writeFile(issueMdPath, issueMdLines.join('\n'), 'utf8');

  const noteLines = [
    `# ${dateStr} · 迭代记录：${issue.title}`,
    '',
    `- 问题单 ID：\`${issue.id}\``,
    `- 更新时间：${issue.updatedAt}`,
    '',
    '## 迭代推进留痕',
    '',
    ...(issue.steps || []).map((s) => `- [${s.time}] **${s.action}**：${s.detail}${s.evidence ? `（依据：${s.evidence}）` : ''}`),
    '',
  ];
  await writeFile(noteMdPath, noteLines.join('\n'), 'utf8');

  const docLines = [
    `# ${dateStr} · 模块详细说明：${issue.title}`,
    '',
    `- 关联工作区：${issue.selectedWorkspace ? `${issue.selectedWorkspace.title} (\`${issue.selectedWorkspace.path}\`)` : '默认目录'}`,
    `- 状态：\`${issue.status}\``,
    '',
    ...(issue.artifactSpec ? ['## 预期产物分析', '', ...formatArtifactSpecLines(issue.artifactSpec), ''] : []),
    '## 路由与模块背景',
    '',
    issue.decisionReason || '（暂无）',
    '',
    '## 候选工作区评估',
    '',
    ...(issue.candidates?.length
      ? issue.candidates.map((c, idx) => `${idx + 1}. **${c.workspaceTitle || c.workspaceId}**（路径：\`${c.workspacePath || '默认'}\`，匹配度：${c.score ?? '-'}）\n   - 依据：${c.reason || '无'}`)
      : ['- 无其他候选工作区']),
    '',
  ];
  await writeFile(docMdPath, docLines.join('\n'), 'utf8');

  return { projectDir, issueJsonPath, issueMdPath, noteMdPath, docMdPath };
}

async function followSessionTurn(controller, sessionId, requestId, signal, options = {}) {
  const address = { kind: 'session', sessionId };
  const events = new Map();
  for await (const frame of controller.follow({ address, activate: true, maxMessages: 200 }, signal)) {
    let records = [frame];
    if (frame.type === 'snapshot') {
      const pages = [frame.records];
      let page = frame;
      while (page.hasMore) {
        const beforeSeq = page.records[0]?.event.seq;
        if (beforeSeq === undefined) throw new Error('会话历史分页未推进');
        page = await controller.events({ address, beforeSeq, throughSeq: frame.cursor, maxMessages: 200 }, signal);
        if (!page.records.length || page.records[0].event.seq >= beforeSeq) throw new Error('会话历史分页未推进');
        pages.push(page.records);
      }
      records = pages.reverse().flat();
    }
    for (const record of records) {
      if (record.type === 'event') events.set(record.event.seq, record.event);
    }
    const outcome = readTurnOutcome([...events.values()].sort((a, b) => a.seq - b.seq), requestId, options);
    if (outcome) return outcome;
  }
  throw new Error('会话流中断');
}

function buildDomainSpec() {
  const { defineDomain, domainTable } = loadHostPackage('@deepseek-ai/dsh-storage-domain');
  const { z } = loadHostPackage('zod');

  const stepSchema = z.object({
    time: z.string(),
    action: z.string(),
    detail: z.string(),
    evidence: z.string().optional(),
  });

  const candidateSchema = z.object({
    workspaceId: z.string(),
    workspaceTitle: z.string(),
    workspacePath: z.string(),
    score: z.number().optional(),
    reason: z.string(),
  });

  const workspaceRefSchema = z.object({
    id: z.string(),
    title: z.string(),
    path: z.string(),
  }).nullable();

  const artifactItemSchema = z.object({
    name: z.string().optional(),
    type: z.string(),
    extensions: z.array(z.string()).optional(),
    description: z.string(),
  });

  const artifactSpecSchema = z.object({
    type: z.enum(ARTIFACT_TYPES),
    extensions: z.array(z.string()).optional(),
    description: z.string(),
    items: z.array(artifactItemSchema).optional(),
    source: z.enum(['ai', 'human']).optional(),
  });

  const deliverableSchema = z.object({
    path: z.string(),
    fileType: z.string().optional(),
    source: z.enum(['presented', 'tool', 'referenced']),
    matched: z.string().optional(),
    description: z.string().optional(),
  });

  const issueSchema = z.object({
    id: z.string(),
    title: z.string(),
    prompt: z.string(),
    status: z.enum(['analyzing', 'pending_confirm', 'pending_human', 'dispatched', 'running', 'completed', 'failed']),
    confidence: z.enum(['high', 'medium', 'low']).optional(),
    decisionReason: z.string().optional(),
    uncertaintyQuestion: z.string().optional(),
    candidates: z.array(candidateSchema).optional(),
    selectedWorkspace: workspaceRefSchema.optional(),
    artifactSpec: artifactSpecSchema.optional(),
    deliverables: z.array(deliverableSchema).optional(),
    sessionId: z.string().nullable().optional(),
    requestId: z.string().nullable().optional(),
    sessionPhase: z.string().optional(),
    inputFiles: z.array(z.string()).optional(),
    finalValidation: z.object({
      checked: z.boolean(),
      passed: z.boolean(),
      checkedAt: z.string(),
      report: z.string(),
      expected: z.array(z.object({
        name: z.string(),
        type: z.string().optional(),
        description: z.string().optional(),
        found: z.boolean().optional(),
        path: z.string().optional(),
      })).optional(),
    }).optional(),
    summary: z.string().optional(),
    error: z.string().optional(),
    files: z.object({
      projectDir: z.string().optional(),
      issueJsonPath: z.string(),
      issueMdPath: z.string().optional(),
      noteMdPath: z.string(),
      docMdPath: z.string(),
    }).optional(),
    projectDir: z.string().optional(),
    steps: z.array(stepSchema),
    createdAt: z.string(),
    updatedAt: z.string(),
  });

  const configSchema = z.object({
    dataRoot: z.string(),
    model: z.string().optional(),
    provider: z.string().optional(),
  });

  return defineDomain({
    name: DOMAIN_NAME,
    version: 1,
    compatibleVersions: [],
    global: {
      schema: configSchema,
      initial: () => ({ dataRoot: DEFAULT_DATA_ROOT }),
    },
    tables: {
      issues: domainTable(issueSchema),
    },
  });
}

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function syncIssuesFromDir(rootDir, table) {
  if (!existsSync(rootDir)) return;
  const dirsToScan = [];
  if (existsSync(join(rootDir, 'issue'))) dirsToScan.push(join(rootDir, 'issue'));

  const rootEntries = await readdir(rootDir, { withFileTypes: true }).catch(() => []);
  for (const entry of rootEntries) {
    if (!entry.isDirectory() || ['notes', 'docs', 'issue', 'develop'].includes(entry.name)) continue;
    const subIssueDir = join(rootDir, entry.name, 'issue');
    if (existsSync(subIssueDir)) dirsToScan.push(subIssueDir);
  }

  for (const issueDir of dirsToScan) {
    const entries = await readdir(issueDir, { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
      try {
        const raw = await readFile(join(issueDir, entry.name), 'utf8');
        const parsed = JSON.parse(raw);
        if (parsed?.id && parsed?.prompt && parsed?.status && !table.get(parsed.id)) {
          await table.put(parsed.id, parsed);
        }
      } catch {
        // ignore invalid json
      }
    }
  }
}

let cachedUiSchema = { mtimeMs: -1, uiSchema: null, uiSchemaError: null };
async function loadUiSchema() {
  try {
    const info = await stat(UI_SCHEMA_PATH);
    if (info.mtimeMs === cachedUiSchema.mtimeMs && cachedUiSchema.uiSchema !== null) {
      return { uiSchema: cachedUiSchema.uiSchema, uiSchemaError: cachedUiSchema.uiSchemaError };
    }
    const raw = await readFile(UI_SCHEMA_PATH, 'utf8');
    const parsed = parseYaml(raw);
    cachedUiSchema = { mtimeMs: info.mtimeMs, uiSchema: parsed, uiSchemaError: null };
    return { uiSchema: parsed, uiSchemaError: null };
  } catch (err) {
    return { uiSchema: cachedUiSchema.uiSchema, uiSchemaError: err?.message ?? String(err) };
  }
}

export const inject = [
  'connection',
  'storageDomain',
  'llm',
  'agentDefaultModel',
  'workspaceRegistry',
  'sessionController',
  'sessionQuery',
  'tools',
];

export async function apply(ctx) {
  const { BlockAssembler, createUserMessage } = loadHostPackage('@deepseek-ai/dsh-llm');
  const lifetime = new AbortController();
  const domain = await ctx.storageDomain.open(buildDomainSpec());
  const table = domain.table('issues');
  const jobs = new Map();

  const currentGlobal = domain.global.get();
  const pluginDirLegacy = dirname(fileURLToPath(import.meta.url));
  if (!currentGlobal?.dataRoot || currentGlobal.dataRoot === pluginDirLegacy) {
    await domain.global.set({ ...currentGlobal, dataRoot: DEFAULT_DATA_ROOT });
  }
  const initialRoot = domain.global.get().dataRoot || DEFAULT_DATA_ROOT;
  await ensureRootDir(initialRoot).catch((err) => ctx.logger?.warn('初始化根目录失败', err));
  await syncIssuesFromDir(initialRoot, table).catch((err) => ctx.logger?.warn('读取目录台账失败', err));

  function listWorkspaces() {
    return ctx.workspaceRegistry.list().map((w) => ({
      id: w.id,
      title: w.title || w.path,
      path: w.path,
    }));
  }

  function nowIso() {
    return new Date().toISOString();
  }

  async function saveIssueWithFiles(issue) {
    const rootDir = domain.global.get().dataRoot || DEFAULT_DATA_ROOT;
    const files = await writeIssueArtifacts(rootDir, issue).catch((err) => {
      ctx.logger?.warn('写入问题产物文件失败', err);
      return issue.files;
    });
    const projectDir = files?.projectDir || issue.projectDir;
    // Strip undefined values so the record stays lossless-JSON for table.put and tool output.
    const next = { ...issue, ...(projectDir ? { projectDir } : {}), files, updatedAt: nowIso() };
    for (const key of Object.keys(next)) {
      if (next[key] === undefined) delete next[key];
    }
    await table.put(next.id, next);
    return next;
  }

  function formatEvidenceYaml(parsed, matched) {
    const workspaceLabel = matched
      ? `${matched.title} (${matched.path})`
      : '待人工确认（无唯一高置信度匹配）';
    const explanation = String(parsed.decisionReason || '模型未提供具体依据').replace(/\r?\n/g, ' ').trim();
    const lines = [
      `工作区: ${workspaceLabel}`,
      `解释: ${explanation}`,
    ];
    if (Array.isArray(parsed.candidates) && parsed.candidates.length > 0) {
      lines.push('候选:');
      for (const c of parsed.candidates) {
        const name = c.workspaceTitle || c.workspaceId || '未知工作区';
        const reason = String(c.reason || '').replace(/\r?\n/g, ' ').trim();
        lines.push(`  - 工作区: ${name}`);
        lines.push(`    解释: ${reason || '无'}`);
      }
    }
    return lines.join('\n');
  }

  async function listAvailableModels() {
    const byProvider = new Map();
    const addGroup = (providerId, providerName, models) => {
      if (!providerId || !Array.isArray(models) || !models.length) return;
      let group = byProvider.get(providerId);
      if (!group) {
        group = { providerId, providerName: providerName || providerId, models: [], seen: new Set() };
        byProvider.set(providerId, group);
      }
      for (const m of models) {
        if (!m?.id || group.seen.has(m.id)) continue;
        group.seen.add(m.id);
        group.models.push({ id: m.id, name: m.name || m.id });
      }
    };

    try {
      const catalog = await ctx.sessionController.modelCatalog?.();
      for (const g of catalog?.groups ?? []) {
        addGroup(g.id, g.label || g.name || g.id, g.models);
      }
    } catch {
      // fallback to ctx.llm directly
    }

    try {
      const providers = ctx.llm.listProviders();
      for (const p of providers) {
        try {
          const models = await ctx.llm.listModels(p.id);
          addGroup(p.id, p.name || p.id, models);
        } catch {
          // skip unavailable provider
        }
      }
    } catch {
      // ignore if listProviders unavailable
    }

    return [...byProvider.values()]
      .filter((g) => g.models.length > 0)
      .map(({ providerId, providerName, models }) => ({ providerId, providerName, models }));
  }

  async function resolvePluginModel() {
    const globalCfg = domain.global.get();
    if (globalCfg.model && globalCfg.provider) {
      return { provider: globalCfg.provider, model: globalCfg.model, isCustom: true };
    }
    const hostDefault = ctx.agentDefaultModel.currentSelection();
    if (hostDefault?.provider && hostDefault?.model) {
      return { provider: hostDefault.provider, model: hostDefault.model, isCustom: false };
    }
    const catalog = await listAvailableModels();
    for (const g of catalog) {
      if (g.models.length > 0) {
        return { provider: g.providerId, model: g.models[0].id, isCustom: false };
      }
    }
    throw new Error('请先在插件设置中选择模型，或在 DSH 设置中配置默认模型。');
  }

  async function callLlmJson(systemPrompt, userMessage, purpose, signal) {
    const selection = await resolvePluginModel();
    const call = await ctx.llm.prepareCall(
      { provider: selection.provider, model: selection.model, maxTokens: 1800 },
      signal,
    );
    const options = {
      ...call.config,
      messages: [
        createUserMessage({
          content: [{ type: 'text', text: userMessage }],
          source: { kind: 'dsh-global-issue-agent' },
        }),
      ],
      system: systemPrompt,
      purpose,
      signal,
    };

    const assembler = new BlockAssembler();
    for await (const chunk of call.stream(options)) {
      signal.throwIfAborted();
      assembler.push(chunk);
    }
    if (assembler.finish?.kind === 'error' || assembler.finish?.kind === 'aborted') {
      throw new Error(assembler.finish.failure?.message || `模型流异常结束 (${assembler.finish.kind})`);
    }
    const rawText = assembler.blocks().filter((b) => b.type === 'text').map((b) => b.text).join('\n');
    return {
      parsed: parseJsonFromLlm(rawText),
      modelLabel: `${selection.provider}/${selection.model}`,
    };
  }

  async function triageWithLlm(promptText, workspaces, signal) {
    const systemPrompt = [
      '你是「Agent全局任务代理」的路由分诊与产物分析器。',
      '你的职责有两个：',
      '一、根据用户输入的问题/提案，以及当前可用的工作区列表，判断是否能高确定性地唯一匹配到某个工作区。',
      '二、分析该任务预期应当输出的产物类型（artifactSpec.type）、文件后缀与具体内容要求（artifactSpec.description），例如：word 报告（至少包含哪些章节/要素）、excel 统计表、ppt 汇报、markdown 文档、代码/插件实现等。',
      '',
      '规则：',
      '1. 如果用户输入明确指向某个工作区（名称、路径、业务领域高度吻合且无歧义），设置 decision="auto_dispatch"、confidence="high"，并给出 selectedWorkspaceId 与简要的 decisionReason（说明匹配关键词与工作区特征）。',
      '2. 如果存在多个可能的工作区、工作区列表为空、或用户输入过于宽泛/信息不足无法确定落点，必须设置 decision="pending_human"、confidence="low" 或 "medium"，并说明 uncertaintyQuestion（需要人工确认的问题）与候选工作区评估。',
      '3. artifactSpec.type 必须取自：word | excel | ppt | pdf | markdown | html | code | image | text | other。',
      '4. artifactSpec.description 必须明确写出产物的核心内容要求（例如“Word 报告（.docx），至少包含现状整理、方案对比与风险清单”）。',
      '5. 严格只输出一个合法 JSON 对象（字符串内不要包含未转义的换行或双引号），不要输出 Markdown 代码块或额外解释文字。',
      'JSON 格式：',
      '{',
      '  "title": "不超过24字的简明标题",',
      '  "decision": "auto_dispatch" | "pending_human",',
      '  "confidence": "high" | "medium" | "low",',
      '  "selectedWorkspaceId": "匹配的工作区ID，不确定时为 null",',
      '  "decisionReason": "用一两句话说明路由依据",',
      '  "uncertaintyQuestion": "当 decision 为 pending_human 时，需要人确认的具体问题；否则为空字符串",',
      '  "candidates": [',
      '    { "workspaceId": "id", "workspaceTitle": "title", "workspacePath": "path", "score": 0.9, "reason": "匹配依据" }',
      '  ],',
      '  "artifactSpec": {',
      '    "type": "word",',
      '    "extensions": [".docx"],',
      '    "description": "至少包含……的具体产物描述",',
      '    "items": [',
      '      { "name": "预期的文件名（含扩展名，能确定时必填）", "type": "word", "extensions": [".docx"], "description": "该产物文件的内容要求" }',
      '    ]',
      '  }',
      '}',
    ].join('\n');

    const userMessage = [
      '## 当前可用工作区列表',
      workspaces.length
        ? workspaces.map((w, i) => `${i + 1}. ID: ${w.id} | 名称: ${w.title} | 路径: ${w.path}`).join('\n')
        : '（当前无已注册工作区）',
      '',
      '## 用户输入的问题/提案',
      promptText,
    ].join('\n');

    const { parsed, modelLabel } = await callLlmJson(systemPrompt, userMessage, 'global-issue-triage', signal);
    // callLlmJson only returns { parsed, modelLabel }; the artifact spec lives inside
    // parsed.artifactSpec and must be normalized here so callers always get a valid spec.
    const artifactSpec = normalizeArtifactSpec(parsed.artifactSpec, promptText, 'ai');
    return {
      parsed,
      artifactSpec,
      modelLabel,
    };
  }

  async function analyzeArtifactsWithLlm(promptText, workspace, signal) {
    const systemPrompt = [
      '你是「Agent全局任务代理」的产物规格分析器。',
      '请分析用户输入的问题/提案预期需要输出什么类型的产物以及具体内容描述。',
      'type 必须取自：word | excel | ppt | pdf | markdown | html | code | image | text | other。',
      'items 中每一项必须给出 name（预期产物的完整文件名，含扩展名，用于后续产物精确匹配）；能推导出多个预期文件时逐项列出。',
      '严格只输出一个合法 JSON 对象：',
      '{',
      '  "type": "word",',
      '  "extensions": [".docx"],',
      '  "description": "例如：Word (.docx) 分析报告，至少包含背景、核心发现与建议清单",',
      '  "items": [ { "name": "插件UI设计语言规范.docx", "type": "word", "extensions": [".docx"], "description": "..." } ]',
      '}',
    ].join('\n');

    const userMessage = [
      `目标工作区：${workspace ? `${workspace.title} (${workspace.path})` : '未指定'}`,
      '任务内容：',
      promptText,
    ].join('\n');

    const { parsed, modelLabel } = await callLlmJson(systemPrompt, userMessage, 'global-issue-artifacts', signal);
    return {
      artifactSpec: normalizeArtifactSpec(parsed, promptText, 'ai'),
      modelLabel,
    };
  }

/** Map a turn outcome status onto the closed issue-status enum stored in the domain. */
function issueStatusOfTurnOutcome(turnStatus) {
  switch (turnStatus) {
    case 'completed':
      return 'completed';
    case 'waiting_human':
      return 'running';
    case 'cancelled':
      return 'failed';
    default:
      return 'failed';
  }
}

/**
 * Final acceptance check: every expected deliverable (items with a name) must
 * exist on disk with exactly matching basename and declared extension.
 * @param deliverables - filtered deliverable list recorded on the issue.
 * @param artifactSpec - normalized artifact spec.
 * @returns `{ passed, expected: [...], report }`.
 */
function verifyDeliverablesOnDisk(deliverables, artifactSpec) {
  const items = (artifactSpec?.items || []).filter((it) => String(it.name || '').trim());
  if (!items.length) {
    return { passed: true, expected: [], report: '预期产物清单未定义文件名，跳过精确校验。' };
  }
  const normalizedBase = (p) => String(p || '').replace(/\\/g, '/').slice(String(p || '').replace(/\\/g, '/').lastIndexOf('/') + 1).toLowerCase();
  const expected = items.map((it) => {
    const name = String(it.name).trim();
    const nameLower = name.toLowerCase();
    const dot = nameLower.lastIndexOf('.');
    const ext = dot > 0 ? nameLower.slice(dot) : '';
    const found = (deliverables || []).find((d) => normalizedBase(d.path) === nameLower);
    return {
      name,
      type: it.type,
      description: it.description,
      found: Boolean(found),
      path: found?.path || '',
    };
  });
  const missing = expected.filter((e) => !e.found);
  return {
    passed: missing.length === 0,
    expected,
    report: missing.length === 0
      ? `全部 ${expected.length} 项预期产物均精确匹配。`
      : `缺少 ${missing.length} 项预期产物：${missing.map((m) => m.name).join('、')}`,
  };
}

/**
 * Final validation layer, run after a proposal transitions to 已完成:
 * verify every expected deliverable name+format exists on disk; on failure,
 * send a follow-up message into the conversation explaining what is missing
 * and set the proposal back to running until the agent produces the files.
 */
async function runFinalValidation(issueId, passedDeliverables) {
  const issue = table.get(issueId);
  if (!issue?.sessionId) return;
  if (issue.finalValidation?.checked) return;
  const check = verifyDeliverablesOnDisk(passedDeliverables, issue.artifactSpec);
  const now = nowIso();
  if (check.passed) {
    await saveIssueWithFiles({
      ...table.get(issueId),
      finalValidation: { checked: true, passed: true, checkedAt: now, report: check.report, expected: check.expected },
      steps: [
        ...table.get(issueId).steps,
        { time: now, action: '最终校验通过', detail: check.report, evidence: `sessionId=${issue.sessionId}` },
      ],
    });
    return;
  }

  await saveIssueWithFiles({
    ...table.get(issueId),
    status: 'running',
    sessionPhase: 'running',
    finalValidation: { checked: true, passed: false, checkedAt: now, report: check.report, expected: check.expected },
    error: `最终校验未通过：${check.report}`,
    steps: [
      ...table.get(issueId).steps,
      { time: now, action: '最终校验未通过，已通知对话补齐产物', detail: check.report, evidence: `sessionId=${issue.sessionId}` },
    ],
  });

  const requestId = randomUUID();
  await ctx.sessionController.prompt(
    {
      sessionId: issue.sessionId,
      requestId,
      mode: 'queue',
      content: [{
        type: 'text',
        text: [
          `[Agent全局任务代理 · ${issue.id}] 最终校验未通过`,
          `原因：${check.report}`,
          '预期产物清单（最终文件名必须完全一致，含扩展名）：',
          ...check.expected.map((e, i) => `  ${i + 1}. ${e.name} —— ${e.description || e.type}`),
          '请补齐缺失的产物文件（保持文件名与上述完全一致），完成后再次使用 `present` 工具声明全部最终产物文件。',
        ].join('\n'),
      }],
    },
    lifetime.signal,
  );
  runInBackground(issueId, async () => {
    try {
      const outcome = await followSessionTurn(
        ctx.sessionController,
        issue.sessionId,
        requestId,
        lifetime.signal,
        { cwd: issue.selectedWorkspace?.path || '' },
      );
      const latest = table.get(issueId);
      if (!latest) return;
      const filtered = filterDeliverablesBySpec(outcome.deliverables || [], latest.artifactSpec);
      const recheck = verifyDeliverablesOnDisk(filtered, latest.artifactSpec);
      if (recheck.passed) {
        await saveIssueWithFiles({
          ...latest,
          status: 'completed',
          sessionPhase: undefined,
          finalValidation: { checked: true, passed: true, checkedAt: nowIso(), report: recheck.report, expected: recheck.expected },
          summary: outcome.summary || latest.summary || '',
          error: '',
          deliverables: filtered,
          steps: [
            ...latest.steps,
            { time: nowIso(), action: '补齐后最终校验通过', detail: recheck.report, evidence: `sessionId=${latest.sessionId}` },
          ],
        });
      } else {
        await saveIssueWithFiles({
          ...latest,
          error: `最终校验仍未通过：${recheck.report}`,
          deliverables: filtered,
          steps: [
            ...latest.steps,
            { time: nowIso(), action: '补齐轮次结束，校验仍未通过', detail: recheck.report, evidence: `sessionId=${latest.sessionId}` },
          ],
        });
      }
    } catch (err) {
      if (!lifetime.signal.aborted) {
        const latest = table.get(issueId);
        if (latest) {
          await saveIssueWithFiles({
            ...latest,
            steps: [
              ...latest.steps,
              { time: nowIso(), action: '补齐轮次跟踪失败', detail: err?.message ?? String(err) },
            ],
          });
        }
      }
    }
  });
}

/**
 * Map a live conversation phase onto the proposal-level vocabulary. Proposals
 * surface only 待批 / 执行中 / 已完成 / 失败 — raw conversation states like
 * idle/cold/queued never leak through: an idle conversation means the turn is
 * over (completed when the last turn completed), and a queued conversation is
 * still executing.
 */
function proposalStatusOfPhase(phase, effectiveStatus, currentStatus) {
  switch (phase) {
    case 'waiting_approval':
    case 'waiting_question':
    case 'waiting_input':
      return 'running';
    case 'running':
    case 'queued':
      return 'running';
    case 'idle':
    case 'cold':
      return effectiveStatus === 'completed' ? 'completed' : (effectiveStatus === 'waiting_human' ? 'running' : (currentStatus === 'failed' ? 'failed' : 'completed'));
    default:
      return effectiveStatus ? issueStatusOfTurnOutcome(effectiveStatus) : currentStatus;
  }
}

  async function dispatchToWorkspace(issueId, targetWorkspace, humanNote, signal) {
    const current = table.get(issueId);
    if (!current) throw new Error('问题记录不存在');
    if (jobs.has(issueId) && current.status === 'running') return current;

    const requestId = randomUUID();
    const sessionId = `issue-${randomUUID()}`;
    const created = await ctx.sessionController.create({
      sessionId,
      ...(targetWorkspace?.id
        ? { workspaceId: targetWorkspace.id }
        : targetWorkspace?.path
          ? { cwd: targetWorkspace.path }
          : {}),
    });
    const actualSessionId = created?.sessionId || sessionId;

    let updated = await saveIssueWithFiles({
      ...current,
      status: 'running',
      selectedWorkspace: targetWorkspace || null,
      sessionId: actualSessionId,
      requestId,
      deliverables: [],
      steps: [
        ...current.steps,
        {
          time: nowIso(),
          action: '分发并创建会话',
          detail: `已在工作区「${targetWorkspace?.title || '默认目录'}」创建原生会话 ${actualSessionId}`,
          evidence: humanNote ? `人工确认（${humanNote}）` : '高置信度自动路由',
        },
      ],
    });

    const projectDir = updated.projectDir || updated.files?.projectDir;
    const spec = updated.artifactSpec;
    const namedItems = (spec?.items || []).filter((it) => String(it.name || '').trim());
    const artifactLines = spec
      ? [
          '预期输出产物要求（请务必严格满足）：',
          `- 产物类型：${spec.type}${spec.extensions?.length ? `（建议扩展名：${spec.extensions.join(', ')}）` : ''}`,
          `- 内容要求：${spec.description}`,
          ...(namedItems.length
            ? [
                '- 预期产物文件清单（最终文件名必须与以下名称完全一致，不要产生清单之外的产物文件）：',
                ...namedItems.map((it, idx) => `  ${idx + 1}. ${it.name} —— ${it.description}`),
              ]
            : []),
          ...(spec.items?.length && !namedItems.length
            ? spec.items.map((it, idx) => `  ${idx + 1}. [${it.type}] ${it.description}`)
            : []),
          '- 交付规范：生成真实产物文件后，结束前务必调用 `present` 工具声明最终输出文件（用于 DSH 预览），并在总结中附带文件真实路径。',
        ]
      : [
          '交付规范：生成实际文件产物后，结束前请使用 `present` 工具声明输出文件路径，方便用户预览。',
        ];

    const inputFiles = Array.isArray(updated.inputFiles) ? updated.inputFiles : [];
    const dispatchPrompt = [
      `[Agent全局任务代理 · ${updated.id}]`,
      `标题：${updated.title}`,
      `分发依据：\n${updated.decisionReason || '人工指定'}`,
      ...artifactLines,
      ...(inputFiles.length
        ? [
            '用户提供的输入文件（可直接读取使用）：',
            ...inputFiles.map((p, idx) => `  ${idx + 1}. ${p}`),
          ]
        : []),
      ...(projectDir ? [`立项目录：${projectDir}（请严格遵守该目录下的 AGENTS.md：迭代记录写 notes/、模块说明写 docs/、推进内容写 issue/，所有文件按 YYYYMMDD_xxxxx 命名；若需代码开发或文件夹之外的其他内容处理，请在立项根目录创建 develop/ 并在其中进行）`] : []),
      ...(humanNote ? [`人工补充说明：${humanNote}`] : []),
      '',
      '原始问题/提案：',
      updated.prompt,
    ].join('\n');

    await ctx.sessionController.prompt(
      {
        sessionId: actualSessionId,
        requestId,
        mode: 'queue',
        content: [{ type: 'text', text: dispatchPrompt }],
      },
      signal,
    );

    try {
      const outcome = await followSessionTurn(
        ctx.sessionController,
        actualSessionId,
        requestId,
        signal,
        { cwd: targetWorkspace?.path || '' },
      );
      const latest = table.get(issueId);
      const waitingHuman = outcome.status === 'waiting_human';
      updated = await saveIssueWithFiles({
        ...latest,
        status: issueStatusOfTurnOutcome(outcome.status),
        sessionPhase: waitingHuman ? 'waiting_human' : undefined,
        summary: outcome.summary,
        error: outcome.error,
        deliverables: filterDeliverablesBySpec(outcome.deliverables || [], latest.artifactSpec),
        steps: [
          ...latest.steps,
          {
            time: nowIso(),
            action: waitingHuman
              ? '对话进入等待用户决策'
              : outcome.status === 'completed' ? '首轮对话完成' : '首轮对话异常',
            detail: waitingHuman
              ? `Turn 因阻塞或用户决策结束（产物 ${outcome.deliverables?.length || 0} 项），等待人工处理`
              : outcome.status === 'completed'
                ? `目标工作区 Agent 已返回首轮结果（提取产物 ${outcome.deliverables?.length || 0} 项）`
                : (outcome.error || '执行失败'),
            evidence: `sessionId=${actualSessionId}`,
          },
        ],
      });
      // 最终校验层：首轮完成即校验预期产物，不通过自动回发消息补齐。
      if (updated.status === 'completed') {
        await runFinalValidation(issueId, updated.deliverables || []);
        updated = table.get(issueId) || updated;
      }
    } catch (err) {
      if (!signal.aborted) {
        const latest = table.get(issueId);
        await saveIssueWithFiles({
          ...latest,
          status: 'failed',
          error: err?.message ?? String(err),
          steps: [
            ...latest.steps,
            { time: nowIso(), action: '跟踪会话失败', detail: err?.message ?? String(err) },
          ],
        });
      }
    }
    return updated;
  }

  function runInBackground(issueId, fn) {
    if (jobs.has(issueId)) return;
    const job = Promise.resolve()
      .then(fn)
      .catch((err) => ctx.logger?.error('全局任务代理后台执行失败', err))
      .finally(() => jobs.delete(issueId));
    jobs.set(issueId, job);
  }

  async function submitPrompt(promptText, preSpec, inputFilePaths) {
    const clean = String(promptText || '').trim();
    if (!clean) throw new HttpError(400, '请输入问题或提案内容');

    const id = `ISS-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${randomUUID().slice(0, 6)}`;
    const now = nowIso();
    const userSpec = preSpec && (String(preSpec.type || '').trim() || String(preSpec.description || '').trim())
      ? normalizeArtifactSpec({ ...preSpec, source: 'human' }, clean, 'human')
      : null;
    const paths = String(inputFilePaths || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean).slice(0, 32);
    const initialIssue = await saveIssueWithFiles({
      id,
      title: clean.slice(0, 24),
      prompt: clean,
      status: 'analyzing',
      confidence: 'low',
      decisionReason: '正在调用 ctx.llm 分析目标工作区与预期产物规格...',
      uncertaintyQuestion: '',
      candidates: [],
      selectedWorkspace: null,
      artifactSpec: userSpec || normalizeArtifactSpec(null, clean, 'ai'),
      inputFiles: paths,
      deliverables: [],
      sessionId: null,
      requestId: null,
      summary: '',
      error: '',
      steps: [
        { time: now, action: '接收全局对话输入', detail: `已创建问题单 ${id}${paths.length ? `（含 ${paths.length} 个输入文件）` : ''}`, evidence: '用户提交' },
      ],
      createdAt: now,
      updatedAt: now,
    });

    runInBackground(id, async () => {
      try {
        const workspaces = listWorkspaces();
        const { parsed, artifactSpec: aiSpec, modelLabel } = await triageWithLlm(clean, workspaces, lifetime.signal);
        const matched = workspaces.find((w) => w.id === parsed.selectedWorkspaceId) || null;
        // triageWithLlm always returns a normalized spec, but keep a hard fallback so a
        // malformed model reply can never crash the background job on `spec.type`.
        const safeAiSpec = aiSpec || normalizeArtifactSpec(null, clean, 'ai');
        // 提交时用户显式设置的产物要求优先；未指定 items 时并入 AI 分析的预期产物清单。
        let spec = safeAiSpec;
        if (userSpec) {
          spec = {
            ...userSpec,
            items: (userSpec.items && userSpec.items.length > 0)
              ? userSpec.items
              : (safeAiSpec.items || []),
            source: 'human',
          };
        }

        const base = table.get(id);
        const yamlReason = formatEvidenceYaml(parsed, matched);
        const analyzed = await saveIssueWithFiles({
          ...base,
          title: String(parsed.title || base.title).slice(0, 40),
          confidence: parsed.confidence || 'low',
          decisionReason: yamlReason,
          uncertaintyQuestion: parsed.uncertaintyQuestion || '',
          candidates: Array.isArray(parsed.candidates) ? parsed.candidates : [],
          selectedWorkspace: matched,
          artifactSpec: spec,
          // 分发分析完成后一律先进入待确认：用户核对输入与预期产物后再开始执行。
          status: 'pending_confirm',
          steps: [
            ...base.steps,
            {
              time: nowIso(),
              action: '分流与产物分析完成，等待用户确认执行',
              detail: `建议工作区：${matched ? matched.title : '待人工选择'}（置信度：${parsed.confidence || 'low'}）；预期产物：${spec.type}${spec.items?.length ? ` × ${spec.items.length} 项` : ''}`,
              evidence: `模型 ${modelLabel}\n${yamlReason}`,
            },
          ],
        });
        return analyzed;
      } catch (err) {
        if (lifetime.signal.aborted) return;
        const base = table.get(id);
        await saveIssueWithFiles({
          ...base,
          status: 'pending_human',
          confidence: 'low',
          decisionReason: `自动分流分析失败：${err?.message ?? String(err)}`,
          uncertaintyQuestion: '自动判定出错，请人工选择目标工作区、确认产物要求并推进分发。',
          error: err?.message ?? String(err),
          steps: [
            ...base.steps,
            { time: nowIso(), action: '分流异常转人工', detail: err?.message ?? String(err) },
          ],
        });
      }
    });

    return initialIssue;
  }

  async function confirmHumanDispatch(issueId, workspaceId, humanNote, rawSpec) {
    const issue = table.get(issueId);
    if (!issue) throw new HttpError(404, '问题单不存在');
    if (jobs.has(issueId) || ACTIVE_STATUSES.has(issue.status)) {
      throw new HttpError(409, '任务正在分析或执行中，请等待完成后再操作');
    }
    const workspaces = listWorkspaces();
    const target = workspaceId ? workspaces.find((w) => w.id === workspaceId) : null;
    if (workspaceId && !target) throw new HttpError(400, '所选工作区不存在');

    const nextSpec = rawSpec ? normalizeArtifactSpec(rawSpec, issue.prompt, 'human') : issue.artifactSpec;
    const updated = await saveIssueWithFiles({
      ...issue,
      status: 'dispatched',
      selectedWorkspace: target,
      ...(nextSpec ? { artifactSpec: nextSpec } : {}),
      error: '',
      steps: [
        ...issue.steps,
        {
          time: nowIso(),
          action: '人工确认推进',
          detail: `指定工作区：${target ? target.title : 'DSH 默认目录'}${nextSpec ? `；产物类型：${nextSpec.type}` : ''}`,
          evidence: humanNote || '人工点击确认分发',
        },
      ],
    });

    runInBackground(issueId, async () => {
      await dispatchToWorkspace(issueId, target, humanNote || '', lifetime.signal);
    });

    return updated;
  }

  async function confirmBatchDispatch(items) {
    if (!Array.isArray(items) || items.length === 0) {
      throw new HttpError(400, '请至少选择一条待推进提案');
    }
    const deduped = [];
    const seen = new Set();
    for (const item of items) {
      const id = String(item?.id || '').trim();
      if (!id || seen.has(id)) continue;
      seen.add(id);
      deduped.push(item);
    }
    const settled = await Promise.allSettled(
      deduped.map(async (item) => {
        const id = String(item?.id || '').trim();
        const current = table.get(id);
        const wsId = item?.workspaceId !== undefined
          ? String(item.workspaceId || '')
          : (current?.selectedWorkspace?.id || current?.candidates?.[0]?.workspaceId || '');
        const issue = await confirmHumanDispatch(id, wsId, String(item?.note || ''), item?.artifactSpec);
        return { id, ok: true, issue };
      }),
    );
    return settled.map((res, idx) => (
      res.status === 'fulfilled'
        ? res.value
        : { id: String(deduped[idx]?.id || ''), ok: false, error: res.reason?.message ?? String(res.reason) }
    ));
  }

  async function retryTriage(issueId) {
    const issue = table.get(issueId);
    if (!issue) throw new HttpError(404, '问题单不存在');
    if (jobs.has(issueId) || issue.status === 'analyzing' || issue.status === 'running') {
      throw new HttpError(409, '任务正在运行中，请稍后再试');
    }

    const updated = await saveIssueWithFiles({
      ...issue,
      status: 'analyzing',
      confidence: 'low',
      decisionReason: '正在重新调用模型分析目标工作区与预期产物...',
      uncertaintyQuestion: '',
      error: '',
      steps: [
        ...issue.steps,
        {
          time: nowIso(),
          action: '重新执行分流与产物分析',
          detail: '用户触发重新分析目标工作区及预期产物',
          evidence: '人工重跑前置步骤',
        },
      ],
    });

    runInBackground(issueId, async () => {
      try {
        const workspaces = listWorkspaces();
        const { parsed, artifactSpec, modelLabel } = await triageWithLlm(issue.prompt, workspaces, lifetime.signal);
        const matched = workspaces.find((w) => w.id === parsed.selectedWorkspaceId) || null;
        const canAutoDispatch = parsed.decision === 'auto_dispatch' && parsed.confidence === 'high' && matched;

        const base = table.get(issueId);
        const yamlReason = formatEvidenceYaml(parsed, matched);
        const analyzed = await saveIssueWithFiles({
          ...base,
          title: String(parsed.title || base.title).slice(0, 40),
          confidence: parsed.confidence || 'low',
          decisionReason: yamlReason,
          uncertaintyQuestion: parsed.uncertaintyQuestion || '',
          candidates: Array.isArray(parsed.candidates) ? parsed.candidates : [],
          selectedWorkspace: matched,
          artifactSpec,
          status: canAutoDispatch ? 'dispatched' : 'pending_human',
          steps: [
            ...base.steps,
            {
              time: nowIso(),
              action: canAutoDispatch ? '重新分流判定通过' : '重新分流标记待人推进',
              detail: canAutoDispatch
                ? `匹配工作区「${matched.title}」（置信度：high），预期产物：${artifactSpec.type}`
                : `置信度不足或存在歧义（${parsed.confidence || 'low'}），预期产物：${artifactSpec.type}`,
              evidence: `模型 ${modelLabel}\n${yamlReason}`,
            },
          ],
        });

        if (canAutoDispatch) {
          await dispatchToWorkspace(analyzed.id, matched, '', lifetime.signal);
        }
      } catch (err) {
        if (lifetime.signal.aborted) return;
        const base = table.get(issueId);
        await saveIssueWithFiles({
          ...base,
          status: 'pending_human',
          confidence: 'low',
          decisionReason: `重新分流分析失败：${err?.message ?? String(err)}`,
          uncertaintyQuestion: '自动判定出错，请人工选择目标工作区并确认分发。',
          error: err?.message ?? String(err),
          steps: [
            ...base.steps,
            { time: nowIso(), action: '重新分流异常转人工', detail: err?.message ?? String(err) },
          ],
        });
      }
    });

    return updated;
  }

  async function analyzeArtifactsOnly(issueId) {
    const issue = table.get(issueId);
    if (!issue) throw new HttpError(404, '问题单不存在');
    if (jobs.has(issueId) || ACTIVE_STATUSES.has(issue.status)) {
      throw new HttpError(409, '任务正在运行中，请稍后再试');
    }
    const { artifactSpec, modelLabel } = await analyzeArtifactsWithLlm(
      issue.prompt,
      issue.selectedWorkspace,
      lifetime.signal,
    );
    const latest = table.get(issueId);
    if (!latest) throw new HttpError(404, '问题单不存在');
    if (jobs.has(issueId) || ACTIVE_STATUSES.has(latest.status)) {
      throw new HttpError(409, '任务正在运行中，请稍后再试');
    }
    return saveIssueWithFiles({
      ...latest,
      artifactSpec,
      steps: [
        ...latest.steps,
        {
          time: nowIso(),
          action: 'AI 产物规格分析',
          detail: `类型：${artifactSpec.type}；要求：${artifactSpec.description}`,
          evidence: `模型 ${modelLabel}`,
        },
      ],
    });
  }

  async function updateArtifactSpec(issueId, rawSpec) {
    const issue = table.get(issueId);
    if (!issue) throw new HttpError(404, '问题单不存在');
    const artifactSpec = normalizeArtifactSpec(rawSpec, issue.prompt, 'human');
    return saveIssueWithFiles({
      ...issue,
      artifactSpec,
      steps: [
        ...issue.steps,
        {
          time: nowIso(),
          action: '人工更新预期产物',
          detail: `类型：${artifactSpec.type}；要求：${artifactSpec.description}`,
          evidence: '面板人工编辑',
        },
      ],
    });
  }

  async function retryDispatchOnly(issueId, workspaceId, humanNote, rawSpec) {
    const issue = table.get(issueId);
    if (!issue) throw new HttpError(404, '问题单不存在');
    if (jobs.has(issueId) || issue.status === 'analyzing' || issue.status === 'running') {
      throw new HttpError(409, '任务正在运行中，请稍后再试');
    }
    const workspaces = listWorkspaces();
    const targetId = workspaceId !== undefined ? workspaceId : (issue.selectedWorkspace?.id ?? '');
    const target = targetId ? workspaces.find((w) => w.id === targetId) : null;
    if (targetId && !target) throw new HttpError(400, '目标工作区不存在');

    const nextSpec = rawSpec ? normalizeArtifactSpec(rawSpec, issue.prompt, 'human') : issue.artifactSpec;
    const updated = await saveIssueWithFiles({
      ...issue,
      status: 'dispatched',
      selectedWorkspace: target,
      ...(nextSpec ? { artifactSpec: nextSpec } : {}),
      error: '',
      steps: [
        ...issue.steps,
        {
          time: nowIso(),
          action: '重新执行分发并生成对话',
          detail: `目标工作区：${target ? target.title : 'DSH 默认目录'}`,
          evidence: humanNote || '人工重跑分发建会话步骤',
        },
      ],
    });

    runInBackground(issueId, async () => {
      await dispatchToWorkspace(issueId, target, humanNote || '', lifetime.signal);
    });

    return updated;
  }

  const PHASE_LABELS = {
    waiting_approval: '等待审批',
    waiting_question: '等待回答',
    waiting_input: '等待用户输入',
    running: '对话执行中',
    queued: '输入已排队待执行',
    idle: '空闲',
    cold: '冷会话（无活跃 Agent）',
    waiting_human: '轮次内等待用户决策',
    unknown: '状态未知',
  };

  async function syncIssueStatus(issueId, options = {}) {
    const issue = table.get(issueId);
    if (!issue?.sessionId) return;
    const shouldSyncActive = ACTIVE_STATUSES.has(issue.status);
    const shouldBackfillDeliverables = issue.status === 'completed' && !Array.isArray(issue.deliverables);
    if (!shouldSyncActive && !shouldBackfillDeliverables && !options.force) return;

    try {
      const [sessionState, log] = await Promise.all([
        ctx.sessionController.state({ sessionId: issue.sessionId }, lifetime.signal).catch((err) => ({ _error: err })),
        ctx.sessionQuery.readSession(issue.sessionId).catch(() => null),
      ]);

      if (sessionState?._error?.code === 'session/not-found' && !log) {
        if (!shouldSyncActive) return;
        await saveIssueWithFiles({
          ...issue,
          status: 'failed',
          sessionPhase: 'lost',
          error: '关联会话已不存在',
          steps: [
            ...issue.steps,
            { time: nowIso(), action: '同步会话状态', detail: '宿主中未找到对应原生会话', evidence: issue.sessionId },
          ],
        });
        return;
      }

      const events = log?.events || [];
      const parseOpts = { cwd: issue.selectedWorkspace?.path || log?.session?.cwd || '' };
      const dispatchOutcome = issue.requestId ? readTurnOutcome(events, issue.requestId, parseOpts) : null;
      const latestOutcome = readLatestTurnOutcome(events, parseOpts);

      const phase = classifySessionPhase(sessionState, events);
      const phaseLabel = PHASE_LABELS[phase] || phase;
      const liveBusy = phase === 'running' || phase === 'queued'
        || phase === 'waiting_approval' || phase === 'waiting_question' || phase === 'waiting_input';

      // Authoritative outcome: manual continuation turns (turn number greater than the
      // plugin's dispatched turn, or turns without a plugin requestId) win over the
      // originally dispatched turn, so a failed task recovers after the user continues it.
      const hasFollowUp = Boolean(
        latestOutcome
        && (!dispatchOutcome
          || (Number.isSafeInteger(latestOutcome.turn) && Number.isSafeInteger(dispatchOutcome.turn) && latestOutcome.turn > dispatchOutcome.turn)),
      );
      const effective = hasFollowUp ? latestOutcome : (dispatchOutcome || latestOutcome);
      const livePhase = liveBusy ? phase : (effective?.status === 'waiting_human' ? 'waiting_human' : (effective?.status === 'completed' ? (phase === 'unknown' ? 'idle' : phase) : (hasFollowUp ? phase : undefined)));

      if (liveBusy || effective) {
        const latest = table.get(issueId);
        if (!latest) return;
        const deliverables = filterDeliverablesBySpec(effective?.deliverables || latest.deliverables || [], latest.artifactSpec);
        const deliverablesChanged = JSON.stringify(latest.deliverables || []) !== JSON.stringify(deliverables);

        let nextStatus;
        let nextPhase;
        if (liveBusy) {
          nextStatus = proposalStatusOfPhase(phase, undefined, latest.status);
          // Raw conversation phases (running/queued) stay internal; only user-blocking
          // waits are recorded so the queue can explain why a proposal needs attention.
          nextPhase = phase.startsWith('waiting') ? phase : undefined;
        } else {
          nextStatus = proposalStatusOfPhase(phase, effective.status, latest.status);
          nextPhase = effective.status === 'waiting_human' ? 'waiting_human' : undefined;
        }
        const statusChanged = latest.status !== nextStatus;
        if (!statusChanged && !deliverablesChanged && !options.force && latest.sessionPhase === nextPhase) return;

        const stepEntry = statusChanged
          ? {
              time: nowIso(),
              action: '同步会话最新状态',
              detail: hasFollowUp && !liveBusy
                ? `检测到分发后有新的对话轮次（第 ${latestOutcome.turn} 轮），按最新轮次更新状态为「${nextStatus}」`
                : liveBusy
                  ? `宿主实时状态：${phaseLabel}`
                  : `按会话当前状态更新为「${nextStatus}」`,
              evidence: `sessionId=${latest.sessionId}`,
            }
          : null;

        await saveIssueWithFiles({
          ...latest,
          status: nextStatus,
          sessionPhase: nextPhase,
          summary: (liveBusy ? (latest.summary || '') : (effective.summary || latest.summary || '')),
          error: nextStatus === 'failed' ? (effective.error || latest.error) : '',
          deliverables,
          steps: stepEntry ? [...latest.steps, stepEntry] : latest.steps,
        });
        // 最终校验层：提案状态变为已完成且尚未校验时，检查预期产物是否精确存在。
        if (nextStatus === 'completed' && phase !== 'waiting_human') {
          await runFinalValidation(issueId, deliverables);
        }
      }
    } catch (err) {
      ctx.logger?.warn(`同步会话 ${issue.sessionId} 状态失败`, err);
    }
  }

  async function buildStatusPayload() {
    const globalCfg = domain.global.get();
    const [modelCatalog, activeModel, schemaRes] = await Promise.all([
      listAvailableModels().catch(() => []),
      resolvePluginModel().catch(() => null),
      loadUiSchema(),
    ]);
    const issues = Array.from(table.entries(), ([, v]) => v)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return {
      issues,
      workspaces: listWorkspaces(),
      dataRoot: globalCfg.dataRoot || DEFAULT_DATA_ROOT,
      model: globalCfg.model || '',
      provider: globalCfg.provider || '',
      defaultModel: ctx.agentDefaultModel.currentSelection() || null,
      activeModel,
      modelCatalog,
      uiSchema: schemaRes.uiSchema,
      uiSchemaError: schemaRes.uiSchemaError,
    };
  }

  async function handleHttp(request) {
    try {
      if (request.method === 'GET') {
        const issuesList = Array.from(table.entries(), ([, v]) => v);
        await Promise.all(
          issuesList
            .filter((i) => ACTIVE_STATUSES.has(i.status) || (i.status === 'completed' && !Array.isArray(i.deliverables)))
            .map((i) => syncIssueStatus(i.id)),
        );
        return Response.json(await buildStatusPayload(), { headers: { 'cache-control': 'no-store' } });
      }

      if (request.method !== 'POST') throw new HttpError(405, 'Method Not Allowed');
      const body = await request.json().catch(() => null);
      if (!body || typeof body !== 'object') throw new HttpError(400, '无效请求体');

      if (body.action === 'submit') {
        const issue = await submitPrompt(body.prompt, body.artifactSpec, body.inputFilePaths);
        return Response.json({ issue }, { headers: { 'cache-control': 'no-store' } });
      }
      if (body.action === 'confirm') {
        const issue = await confirmHumanDispatch(body.id, body.workspaceId || '', body.note || '', body.artifactSpec);
        return Response.json({ issue }, { headers: { 'cache-control': 'no-store' } });
      }
      if (body.action === 'confirm_batch') {
        const results = await confirmBatchDispatch(body.items);
        return Response.json({ results }, { headers: { 'cache-control': 'no-store' } });
      }
      if (body.action === 'retry_triage') {
        const issue = await retryTriage(body.id);
        return Response.json({ issue }, { headers: { 'cache-control': 'no-store' } });
      }
      if (body.action === 'analyze_artifacts') {
        const issue = await analyzeArtifactsOnly(body.id);
        return Response.json({ issue }, { headers: { 'cache-control': 'no-store' } });
      }
      if (body.action === 'update_artifacts') {
        const issue = await updateArtifactSpec(body.id, body.artifactSpec);
        return Response.json({ issue }, { headers: { 'cache-control': 'no-store' } });
      }
      if (body.action === 'retry_dispatch') {
        const issue = await retryDispatchOnly(body.id, body.workspaceId, body.note || '', body.artifactSpec);
        return Response.json({ issue }, { headers: { 'cache-control': 'no-store' } });
      }
      if (body.action === 'sync') {
        if (body.id) {
          await syncIssueStatus(body.id, { force: true });
          return Response.json({ issue: table.get(body.id) || null }, { headers: { 'cache-control': 'no-store' } });
        }
        const issuesList = Array.from(table.entries(), ([, v]) => v);
        await Promise.all(issuesList.map((i) => syncIssueStatus(i.id, { force: true })));
        return Response.json(await buildStatusPayload(), { headers: { 'cache-control': 'no-store' } });
      }
      if (body.action === 'configure') {
        const nextRoot = String(body.dataRoot || '').trim();
        const nextModel = String(body.model || '').trim();
        const nextProvider = String(body.provider || '').trim();
        if (!nextRoot || !isAbsolute(nextRoot)) throw new HttpError(400, '数据根目录必须是绝对路径');
        if ((nextModel && !nextProvider) || (!nextModel && nextProvider)) {
          throw new HttpError(400, 'Provider 与 Model ID 需同时填写，或同时留空以默认使用 ctx.llm');
        }
        await ensureRootDir(nextRoot);
        await syncIssuesFromDir(nextRoot, table);
        await domain.global.set({ dataRoot: nextRoot, model: nextModel, provider: nextProvider });
        return Response.json(
          { dataRoot: nextRoot, model: nextModel, provider: nextProvider },
          { headers: { 'cache-control': 'no-store' } },
        );
      }
      throw new HttpError(400, '未知操作');
    } catch (err) {
      return Response.json(
        { error: err?.message ?? String(err) },
        { status: err instanceof HttpError ? err.status : 500, headers: { 'cache-control': 'no-store' } },
      );
    }
  }

  const unregisterFetch = ctx.connection.fetch.register({
    path: API_ROUTE,
    methods: ['GET', 'POST'],
    requestBody: 'buffered',
    fetch: handleHttp,
  });

  const unregisterTool = ctx.tools.register({
    name: 'global_issue_agent',
    description: 'Agent全局任务代理：提交全局问题/提案进行模型分诊与预期产物分析（不确定项标记为待人推进），或查询台账、人工确认分发、同步输出产物。',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['list', 'submit', 'confirm', 'analyze_artifacts', 'sync'] },
        prompt: { type: 'string', description: 'submit 时传入的问题或提案内容' },
        inputFilePaths: { type: 'string', description: '输入文件路径，多行分隔（attach 面板选择输入文件时传入）' },
        artifactSpec: {
          type: 'object',
          description: 'submit 时可选的预期产物要求（type/description/items），提交前由用户设置',
          properties: {
            type: { type: 'string' },
            description: { type: 'string' },
          },
        },
        id: { type: 'string', description: '问题单 ID（confirm / analyze_artifacts / sync 时使用）' },
        workspaceId: { type: 'string', description: 'confirm 时指定目标工作区 ID（空字符串表示默认目录）' },
        note: { type: 'string', description: 'confirm 时的人工推进依据或补充说明' },
      },
      required: ['action'],
      additionalProperties: false,
    },
    output: {
      schema: { type: 'object' },
      render: (_args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }],
    },
    execute: async (args) => {
      if (args.action === 'list') {
        const currentList = Array.from(table.entries(), ([, v]) => v);
        await Promise.all(
          currentList
            .filter((i) => ACTIVE_STATUSES.has(i.status) || (i.status === 'completed' && !Array.isArray(i.deliverables)))
            .map((i) => syncIssueStatus(i.id)),
        );
        return {
          dataRoot: domain.global.get().dataRoot || DEFAULT_DATA_ROOT,
          workspaces: listWorkspaces(),
          issues: Array.from(table.entries(), ([, v]) => v),
        };
      }
      if (args.action === 'submit') {
        return { issue: await submitPrompt(args.prompt, args.artifactSpec, args.inputFilePaths) };
      }
      if (args.action === 'confirm') {
        return { issue: await confirmHumanDispatch(args.id, args.workspaceId || '', args.note || '') };
      }
      if (args.action === 'analyze_artifacts') {
        return { issue: await analyzeArtifactsOnly(args.id) };
      }
      if (args.action === 'sync') {
        if (args.id) {
          await syncIssueStatus(args.id, { force: true });
          return { issue: table.get(args.id) || null };
        }
        const currentList = Array.from(table.entries(), ([, v]) => v);
        await Promise.all(currentList.map((i) => syncIssueStatus(i.id, { force: true })));
        return { issues: Array.from(table.entries(), ([, v]) => v) };
      }
      throw new Error('未知 action');
    },
  });

  ctx.effect(() => async () => {
    unregisterFetch();
    unregisterTool();
    lifetime.abort();
    await Promise.allSettled([...jobs.values()]);
    await domain.close();
  });
}
