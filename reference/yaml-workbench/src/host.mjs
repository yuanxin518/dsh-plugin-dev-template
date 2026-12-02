import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { homedir } from 'node:os';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadFeatures } from './loader.mjs';
import { createRunner, openRunDomain } from './runner.mjs';

const ROUTE = '/api/yaml-workbench/v1';
const __dirname = dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = resolve(__dirname, '..');
const BUILTIN_FEATURES_DIR = join(PLUGIN_ROOT, 'features');
const BUILTIN_SKILL_FILE = join(PLUGIN_ROOT, 'skills', 'yaml-feature-spec', 'SKILL.md');
/** 插件中文名：同时作为默认工作区标题与目录名。 */
const DEFAULT_WORKSPACE_TITLE = '功能工作台';

/**
 * Ensure initial scaffolding directories exist in plugin root:
 * AGENTS.md, notes/, docs/, issue/, features/, skills/
 */
export function ensureWorkspaceScaffold(rootDir = PLUGIN_ROOT) {
  for (const sub of ['notes', 'docs', 'issue', 'features', 'skills']) {
    const dir = join(rootDir, sub);
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  }
  const agentsPath = join(rootDir, 'AGENTS.md');
  if (!existsSync(agentsPath)) {
    writeFileSync(
      agentsPath,
      `# dsh-yaml-workbench · 功能工作台指南

- \`features/\`: 存放 YAML 约束的功能定义文件（\`*.yaml\` 或 \`<name>/feature.yaml\`）。
- \`skills/\`: 存放可复用的规范 Skill（\`yaml-feature-spec/SKILL.md\`）。
- \`docs/\`: 存放规范说明、设计文档与使用手册。
- \`notes/\`: 存放过程记录、评审纪要与实验笔记。
- \`issue/\`: 存放待排查问题与待人推进事项记录。
`,
      'utf8',
    );
  }
}

function json(body, status = 200) {
  return Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
}

/** JSON-clean projection: tool results must be lossless JSON (no `undefined` values). */
function publicRun(run) {
  if (!run) return run;
  return JSON.parse(JSON.stringify(run));
}

function publicRuns(runs) {
  return (runs || []).map(publicRun);
}

class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function stripSkillFrontmatter(markdown) {
  return markdown.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n*/u, '').trim();
}

/**
 * Resolve (creating once if needed) the plugin's own workspace: a Workspace
 * titled exactly like the plugin's Chinese name. Returns null when the registry
 * is unavailable or creation fails — callers then fall back to the DSH
 * ungrouped default directory.
 */
export async function ensureDefaultWorkspace(ctx) {
  const registry = ctx.workspaceRegistry;
  if (!registry || typeof registry.list !== 'function' || typeof registry.create !== 'function') return null;
  try {
    // Prefer a visible folder beside the user's other workspaces: ~/Documents/功能工作台.
    const home = homedir();
    const documents = join(home, 'Documents');
    const base = existsSync(documents) ? documents : home;
    const dir = join(base, DEFAULT_WORKSPACE_TITLE);

    const existing = registry.list().find(w => (w.title || '') === DEFAULT_WORKSPACE_TITLE);
    if (existing) {
      // Migrate an older record that pointed inside the DSH home/profile directory
      // (or at a directory that no longer exists) to the visible Documents folder.
      const p = (existing.path || '').toLowerCase();
      const inDshHome = p.includes(`${sep}.dsh${sep}`) || (process.env.DSH_PROFILE_DIR
        && p.startsWith(String(process.env.DSH_PROFILE_DIR).toLowerCase()));
      const misplaced = p !== dir.toLowerCase() && (inDshHome || !existsSync(existing.path));
      if (!misplaced) return existing;
      try {
        await registry.delete(existing.id);
      } catch (err) {
        ctx.logger?.warn('yaml-workbench 迁移默认工作区位置失败，继续沿用原工作区', err);
        return existing;
      }
    }

    mkdirSync(dir, { recursive: true });
    const created = await registry.create(dir, DEFAULT_WORKSPACE_TITLE);
    return created ?? null;
  } catch (err) {
    ctx.logger?.warn(`yaml-workbench 创建默认工作区「${DEFAULT_WORKSPACE_TITLE}」失败，回退到 DSH 默认目录`, err);
    return null;
  }
}

export function mountHost(ctx, config = {}) {
  ensureWorkspaceScaffold(PLUGIN_ROOT);

  const lifetime = new AbortController();
  const domainPromise = openRunDomain(ctx.storageDomain).catch(err => {
    ctx.logger?.warn('yaml-workbench storageDomain 初始化失败，降级为内存存储', err);
    return openRunDomain(null);
  });
  const servicePromise = domainPromise.then(domain => {
    const runsTable = domain.table('runs');
    const runner = createRunner(
      ctx,
      runsTable,
      {
        defaultPreset: config.defaultPreset || '',
        historyLimit: Number.isInteger(config.historyLimit) ? config.historyLimit : 50,
      },
      lifetime.signal,
    );
    // Close runs whose conversations no longer exist (Host restarted, session pruned).
    void runner.reconcile().catch(err => ctx.logger?.warn('yaml-workbench 运行记录对账失败', err));
    return { domain, runner };
  });

  let state = loadFeatures({ builtinDir: BUILTIN_FEATURES_DIR });

  function reload() {
    state = loadFeatures({ builtinDir: BUILTIN_FEATURES_DIR });
    return state;
  }

  function validateInputs(feature, inputs = {}) {
    const clean = {};
    for (const field of feature.inputs) {
      let val = inputs[field.key];
      if (val === undefined || val === null) val = field.default;
      if (field.required) {
        const empty =
          val === undefined ||
          val === null ||
          (typeof val === 'string' && !val.trim()) ||
          (Array.isArray(val) && val.length === 0);
        if (empty) throw new ApiError(400, `必填字段「${field.label}」不能为空`);
      }
      clean[field.key] = val;
    }
    return clean;
  }

  async function runOperation(action, params = {}) {
    const { runner } = await servicePromise;

    if (action === 'list_features' || action === 'features') {
      const def = await ensureDefaultWorkspace(ctx);
      return {
        features: state.features,
        diagnostics: state.diagnostics,
        defaultWorkspace: def
          ? { id: def.id, name: def.title || DEFAULT_WORKSPACE_TITLE, path: def.path }
          : { id: '', name: 'DSH 未分组（默认目录）', path: '' },
      };
    }

    if (action === 'reload') {
      const next = reload();
      return {
        features: next.features,
        diagnostics: next.diagnostics,
      };
    }

    if (action === 'run_feature') {
      const feature = state.features.find(f => f.id === params.featureId);
      if (!feature) throw new ApiError(404, `未找到功能 "${params.featureId}"`);
      const cleanInputs = validateInputs(feature, params.inputs || {});
      // Every run lands in the plugin's own workspace; fall back to the DSH
      // ungrouped default directory when that workspace cannot be created.
      const def = await ensureDefaultWorkspace(ctx);
      const run = await runner.startRun({
        feature,
        inputs: cleanInputs,
        requestedWorkspaceId: def?.id ?? '',
      });
      return { run: publicRun(run) };
    }

    if (action === 'prepare_run') {
      const feature = state.features.find(f => f.id === params.featureId);
      if (!feature) throw new ApiError(404, `未找到功能 "${params.featureId}"`);
      const cleanInputs = validateInputs(feature, params.inputs || {});
      const def = await ensureDefaultWorkspace(ctx);
      const run = await runner.prepareRun({
        feature,
        inputs: cleanInputs,
        requestedWorkspaceId: def?.id ?? '',
      });
      return { run: publicRun(run), sessionId: run.sessionId };
    }

    if (action === 'execute_run') {
      const raw = Array.isArray(params.attachments) ? params.attachments : [];
      const attachments = raw
        .filter(a => a && typeof a.receiptId === 'string' && a.receiptId)
        .slice(0, 32)
        .map(a => ({
          receiptId: a.receiptId,
          name: typeof a.name === 'string' ? a.name.slice(0, 200) : 'attachment',
          kind: a.kind === 'image' ? 'image' : 'file',
        }));
      const run = await runner.executeRun(params.runId, { attachments });
      return { run: publicRun(run) };
    }

    if (action === 'resolve_pending') {
      const run = await runner.resolvePendingRun(params.runId, { workspaceId: params.workspaceId ?? '' });
      return { run: publicRun(run) };
    }

    if (action === 'cancel_run') {
      const run = await runner.cancelRun(params.runId);
      return { run: publicRun(run) };
    }

    if (action === 'accept_run') {
      const run = await runner.acceptRun(params.runId);
      return { run: publicRun(run) };
    }

    if (action === 'archive_run') {
      const run = await runner.archiveRun(params.runId);
      return { run: publicRun(run) };
    }

    if (action === 'unarchive_run') {
      const run = await runner.unarchiveRun(params.runId);
      return { run: publicRun(run) };
    }

    if (action === 'delete_run') {
      return await runner.deleteRun(params.runId);
    }

    if (action === 'list_runs' || action === 'runs') {
      return { runs: publicRuns(runner.listRuns(params.featureId)) };
    }

    if (action === 'get_run' || action === 'run') {
      const run = runner.getRun(params.runId);
      if (!run) throw new ApiError(404, '运行记录不存在');
      return { run: publicRun(run) };
    }

    if (action === 'session_status') {
      const run = runner.getRun(params.runId);
      if (!run) throw new ApiError(404, '运行记录不存在');
      const alive = run.sessionId ? await runner.sessionAlive(run.sessionId) : false;
      return { runId: run.id, sessionId: run.sessionId ?? '', alive };
    }

    if (action === 'reconcile') {
      await runner.reconcile();
      return { runs: publicRuns(runner.listRuns(params.featureId)) };
    }

    if (action === 'get_spec' || action === 'spec') {
      const content = existsSync(BUILTIN_SKILL_FILE) ? readFileSync(BUILTIN_SKILL_FILE, 'utf8') : '';
      return { specPath: BUILTIN_SKILL_FILE, content };
    }

    if (action === 'models') {
      const llm = ctx.get?.('llm');
      const defaults = ctx.get?.('agentDefaultModel');
      const current = defaults?.currentSelection?.() ?? null;
      if (!llm) {
        return { current, providers: [], error: '当前运行环境未挂载模型服务' };
      }
      const providers = [];
      for (const provider of llm.listProviders()) {
        let models = [];
        try {
          models = (await llm.listModels(provider.id)).map(m => ({ id: m.id, name: m.name || m.id }));
        } catch (err) {
          ctx.logger?.warn(`yaml-workbench 读取 provider ${provider.id} 模型失败`, err);
        }
        providers.push({ id: provider.id, name: provider.name || provider.id, models });
      }
      return { current, providers };
    }

    if (action === 'select_model') {
      const llm = ctx.get?.('llm');
      const defaults = ctx.get?.('agentDefaultModel');
      if (!llm || !defaults) throw new ApiError(501, '当前运行环境不支持切换模型');
      const provider = String(params.provider || '').trim();
      const model = String(params.model || '').trim();
      if (!provider || !model) throw new ApiError(400, '需要同时指定 provider 与 model');
      // Validate the exact route before persisting, so a broken choice cannot be saved.
      await llm.resolveModelInfo(provider, model);
      const next = { provider, model };
      await defaults.saveSelection(next);
      return { current: defaults.currentSelection?.() ?? next };
    }

    if (action === 'answer_interaction') {
      const runId = String(params.runId || '');
      const interactionId = String(params.interactionId || '');
      const waiter = pendingInteractions.get(interactionId);
      if (!waiter) throw new ApiError(409, '该交互已结束或已处理');
      const { runner } = await servicePromise;
      const run = runner.getRun(runId);
      if (!run || !run.interaction || run.interaction.id !== interactionId) {
        throw new ApiError(409, '交互与任务不匹配');
      }
      if (params.decision === 'approve' || params.decision === 'reject') {
        waiter.settle(params.decision === 'approve' ? 'allowed-once' : 'rejected');
      } else {
        const raw = Array.isArray(params.answers) ? params.answers : [];
        const answers = raw
          .filter(a => a && typeof a.id === 'string')
          .map(a => ({
            id: a.id,
            selected: Array.isArray(a.selected) ? a.selected.map(String).slice(0, 16) : [],
            ...(typeof a.custom === 'string' && a.custom.trim() ? { custom: a.custom.slice(0, 4000) } : {}),
          }));
        if (answers.length === 0) throw new ApiError(400, '请填写或选择答复内容');
        waiter.settle({ answers });
      }
      return { ok: true, run: publicRun(runner.getRun(runId)) };
    }

    throw new ApiError(400, `未知操作: ${action}`);
  }

  // Exact fetch route registered synchronously on ctx.connection.fetch (prefix matching is not supported by connection.fetch)
  const unregisterHttp = ctx.connection.fetch.register({
    path: ROUTE,
    methods: ['GET', 'POST'],
    requestBody: 'buffered',
    fetch: async request => {
      try {
        const url = new URL(request.url);
        if (request.method === 'GET') {
          const action = url.searchParams.get('action') || 'features';
          const params = {
            featureId: url.searchParams.get('featureId') || undefined,
            runId: url.searchParams.get('runId') || undefined,
          };
          return json(await runOperation(action, params));
        }

        const body = await request.json().catch(() => {
          throw new ApiError(400, '请求体必须是合法 JSON');
        });
        if (!body || typeof body.action !== 'string') {
          throw new ApiError(400, '缺少 action 字段');
        }
        return json(await runOperation(body.action, body));
      } catch (err) {
        const status = err instanceof ApiError ? err.status : 500;
        return json({ error: err?.message ?? String(err) }, status);
      }
    },
  });

  // Register Agent Tool when tools service is available
  ctx.inject(['tools'], toolCtx => {
    try {
      toolCtx.tools.register({
        name: 'yaml_workbench',
        description:
          '管理并执行 YAML 约束的功能工作台任务。支持列出功能 (list_features)、刷新 YAML (reload)、触发执行 (run_feature)、查询执行进度与依据 (get_run)、或读取制作规范 (get_spec)。',
        parameters: {
          type: 'object',
          properties: {
            action: {
              type: 'string',
              enum: ['list_features', 'reload', 'run_feature', 'get_run', 'list_runs', 'get_spec', 'models'],
            },
            featureId: { type: 'string' },
            inputs: { type: 'object' },
            workspaceId: { type: 'string' },
            runId: { type: 'string' },
          },
          required: ['action'],
          additionalProperties: false,
        },
        output: {
          schema: { type: 'object' },
          render: (_args, val) => [{ type: 'text', text: JSON.stringify(val, null, 2) }],
        },
        execute: async args => runOperation(args.action, args),
      });
    } catch (err) {
      ctx.logger?.warn('yaml-workbench 注册工具 yaml_workbench 失败', err);
    }
  });

  // Register yaml-feature-spec skill when skills service is available
  if (existsSync(BUILTIN_SKILL_FILE)) {
    ctx.inject(['skills'], skillCtx => {
      try {
        const rawMd = readFileSync(BUILTIN_SKILL_FILE, 'utf8');
        skillCtx.skills.register({
          name: 'yaml-feature-spec',
          description:
            'YAML 功能工作台制作与扩展规范：指导如何在任意目录编写合规的功能 YAML（输入区、Prompt/Skill 过程区、输出区）并集成到工作台。',
          whenToUse: '当用户需要制作、修改、校验或扩展 YAML 工作台功能时使用。',
          source: 'plugin:@local/dsh-yaml-workbench',
          path: BUILTIN_SKILL_FILE,
          content: stripSkillFrontmatter(rawMd),
        });
      } catch (err) {
        ctx.logger?.warn('yaml-workbench 注册技能 yaml-feature-spec 失败', err);
      }
    });
  }

  // Interaction bridge: workbench conversations route approval and question
  // prompts to the plugin UI instead of resolving them inline.
  //   approval/request       -> resolves 'allowed-once' | 'rejected' from the UI
  //   user-questions/request -> resolves { answers } typed/selected in the UI
  const pendingInteractions = new Map(); // interactionId -> { settle }
  if (typeof ctx.on === 'function') {
    ctx.on('agent/created', ({ agent }) => {
      const sessionId = String(agent?.id ?? '');
      if (!sessionId.startsWith('session-yaml-')) return;
      const runId = sessionId.slice('session-yaml-'.length);

      agent.ctx.effect(() => {
        const offApproval = agent.ctx.on('approval/request', async req => {
          const interactionId = randomUUID();
          const { runner } = await servicePromise;
          await runner.publishInteraction(runId, {
            id: interactionId,
            kind: 'approval',
            toolName: req?.toolName,
            reason: req?.reason,
          });
          const outcome = await new Promise(resolve => {
            const settle = value => {
              pendingInteractions.delete(interactionId);
              resolve(value);
            };
            pendingInteractions.set(interactionId, { settle });
            req?.signal?.addEventListener('abort', () => settle('cancelled'), { once: true });
          });
          void runner.settleInteraction(runId, outcome === 'rejected' ? 'rejected' : 'answered');
          return outcome;
        });

        const offQuestion = agent.ctx.on('user-questions/request', async request => {
          const interactionId = randomUUID();
          const { runner } = await servicePromise;
          const questions = (request?.questions || []).map(q => ({
            id: q.id,
            question: q.question,
            ...(q.header ? { header: q.header } : {}),
            ...(q.detail ? { detail: q.detail } : {}),
            ...(q.multiSelect ? { multiSelect: true } : {}),
            ...(Array.isArray(q.options) && q.options.length
              ? { options: q.options.map(o => ({ label: o.label, ...(o.description ? { description: o.description } : {}) })) }
              : {}),
          }));
          await runner.publishInteraction(runId, { id: interactionId, kind: 'question', questions });
          const answers = await new Promise(resolve => {
            const settle = value => {
              pendingInteractions.delete(interactionId);
              resolve(value);
            };
            pendingInteractions.set(interactionId, { settle });
            request?.signal?.addEventListener('abort', () => settle({ answers: [] }), { once: true });
          });
          void runner.settleInteraction(runId, 'answered');
          return answers;
        });

        return () => {
          offApproval();
          offQuestion();
        };
      }, 'yaml-workbench: interaction bridge');
    });
  }

  return () => {
    lifetime.abort();
    unregisterHttp?.();
    for (const [, waiter] of pendingInteractions) waiter.settle({ answers: [] });
    pendingInteractions.clear();
    void domainPromise.then(domain => domain.close?.()).catch(() => {});
  };
}
