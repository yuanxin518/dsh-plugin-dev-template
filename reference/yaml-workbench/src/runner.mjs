import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { renderTemplate } from './schema.mjs';

function loadHostPackage(name, anchorPkg) {
  const roots = [
    process.env.DSH_INSTALL_DIR,
    process.resourcesPath && join(process.resourcesPath, 'app.asar', 'dsh'),
  ];
  for (const root of roots.filter(Boolean)) {
    const load = createRequire(join(root, 'package.json'));
    try {
      if (anchorPkg) {
        const anchor = load.resolve(anchorPkg);
        const anchoredLoad = createRequire(anchor);
        return anchoredLoad(anchoredLoad.resolve(name));
      }
      return load(load.resolve(name));
    } catch {
      continue;
    }
  }
  try {
    const localLoad = createRequire(import.meta.url);
    return localLoad(localLoad.resolve(name));
  } catch {
    return null;
  }
}

export async function openRunDomain(storageDomain) {
  const mod = loadHostPackage('@deepseek-ai/dsh-storage-domain');
  const zodMod = loadHostPackage('zod') || loadHostPackage('zod', '@deepseek-ai/dsh-storage-domain');
  if (!mod || !zodMod || !storageDomain?.open) {
    // Fallback in-memory domain for unit tests outside DSH host
    const mem = new Map();
    return {
      table: () => ({
        get: id => mem.get(id),
        put: async (id, val) => { mem.set(id, val); return val; },
        update: async (id, fn) => {
          const next = fn(mem.get(id));
          mem.set(id, next);
          return next;
        },
        entries: () => mem.entries(),
        delete: async id => mem.delete(id),
      }),
      close: async () => {},
    };
  }

  const { defineDomain, domainTable } = mod;
  const { z } = zodMod;

  const stepSchema = z.object({
    id: z.string(),
    title: z.string(),
    status: z.enum(['done', 'running', 'pending_human', 'failed']),
    basis: z.string(),
    detail: z.string().optional(),
    timestamp: z.string(),
  });

  const runSchema = z.object({
    id: z.string(),
    featureId: z.string(),
    featureName: z.string(),
    processKind: z.enum(['prompt', 'skill']),
    status: z.enum(['pending_human', 'running', 'completed', 'failed', 'cancelled']),
    inputs: z.record(z.string(), z.any()),
    workspaceId: z.string(),
    workspaceName: z.string(),
    workspaceBasis: z.string(),
    pendingReason: z.string().optional(),
    /** Why the run waits for a human: an in-conversation question, an approval, or a lost session. */
    pendingKind: z.enum(['input', 'approval', 'session_lost']).optional(),
    candidates: z.array(z.object({ id: z.string(), name: z.string(), path: z.string().optional(), reason: z.string() })).optional(),
    presetId: z.string().optional(),
    sessionId: z.string().optional(),
    requestId: z.string(),
    assembledPrompt: z.string().optional(),
    steps: z.array(stepSchema),
    output: z.string().optional(),
    outputFormat: z.string().optional(),
    deliverables: z.array(z.object({
      path: z.string(),
      source: z.enum(['presented', 'referenced']),
      description: z.string().optional(),
    })).optional(),
    /** Staged upload receipts from the composer-style attachment area. */
    attachments: z.array(z.object({
      receiptId: z.string(),
      name: z.string(),
      kind: z.enum(['image', 'file']),
    })).optional(),
    error: z.string().optional(),
    /** Live interaction awaiting an answer from the plugin UI. */
    interaction: z.object({
      id: z.string(),
      kind: z.enum(['approval', 'question']),
      toolName: z.string().optional(),
      reason: z.string().optional(),
      questions: z.array(z.object({
        id: z.string(),
        question: z.string(),
        header: z.string().optional(),
        detail: z.string().optional(),
        multiSelect: z.boolean().optional(),
        options: z.array(z.object({ label: z.string(), description: z.string().optional() })).optional(),
      })).optional(),
    }).optional(),
    /** Completion acknowledged by the user; gates the 待验收 / 已完成 split. */
    accepted: z.boolean().optional(),
    /** Hidden from the task list; lives in the archive drawer until restored or deleted. */
    archived: z.boolean().optional(),
    createdAt: z.string(),
    updatedAt: z.string(),
  });

  const spec = defineDomain({
    name: 'yaml_workbench_runs',
    version: 1,
    tables: {
      runs: domainTable(runSchema),
    },
  });

  return storageDomain.open(spec);
}

/**
 * Resolve the target workspace. The workbench always names one explicitly:
 * its own workspace (same title as the plugin's Chinese name), or the DSH
 * ungrouped default directory as the fallback. There is no ambiguous auto
 * matching, so routing is always decided.
 */
export function resolveWorkspaceRouting({ workspaces, requestedWorkspaceId, feature, inputs }) {
  const list = Array.isArray(workspaces) ? workspaces : [];

  if (typeof requestedWorkspaceId === 'string' && requestedWorkspaceId !== '') {
    const found = list.find(w => w.id === requestedWorkspaceId);
    if (found) {
      return {
        decided: true,
        workspaceId: found.id,
        workspaceName: found.title || found.path || found.id,
        basis: `分发至工作台工作区「${found.title || found.path}」`,
      };
    }
  }

  return {
    decided: true,
    workspaceId: '',
    workspaceName: 'DSH 未分组（默认目录）',
    basis: '工作台工作区不可用，兜底使用 DSH 未分组默认目录',
  };
}

/**
 * Assemble prompt text and process evidence from a feature definition and user inputs.
 */
export function buildExecutionPayload(feature, inputs) {
  const hints = feature.output?.schemaHints?.trim()
    ? `\n\n【输出格式约束】\n${feature.output.schemaHints.trim()}`
    : '';

  if (feature.process.kind === 'prompt') {
    const sys = renderTemplate(feature.process.prompt.system || '', inputs).trim();
    const body = renderTemplate(feature.process.prompt.template, inputs).trim();
    const parts = [];
    if (sys) parts.push(`【系统约束】\n${sys}`);
    parts.push(body);
    if (hints) parts.push(hints);
    return {
      prompt: parts.join('\n\n'),
      basis: `过程模式：Prompt 模板（来源：${feature.sourcePath || feature.id}）`,
    };
  }

  // Skill mode
  const sk = feature.process.skill;
  const renderedInst = renderTemplate(sk.instruction, inputs).trim();
  if (sk.mode === 'local') {
    let skillBody = '';
    if (sk.skillFile && existsSync(sk.skillFile)) {
      skillBody = readFileSync(sk.skillFile, 'utf8').trim();
    }
    const text = [
      `请严格遵循以下本地 Skill 规范执行任务（规范文件：${sk.skillFile}）：`,
      '```markdown',
      skillBody.slice(0, 24000),
      '```',
      `【本次任务输入】\n${renderedInst}`,
      hints,
    ]
      .filter(Boolean)
      .join('\n\n');
    return {
      prompt: text,
      basis: `过程模式：本地独立 Skill 包（SKILL.md 路径：${sk.skillFile}）`,
    };
  }

  const text = [`/${sk.name}`, '', renderedInst, hints].filter(Boolean).join('\n');
  return {
    prompt: text,
    basis: `过程模式：DSH 已安装 Skill「${sk.name}」`,
  };
}

const pathPattern = /[A-Za-z]:[\\/][^\s<>"“”（）【】，。；！？`']+/gu;
function extractReferencedFiles(text) {
  const found = new Map();
  for (const raw of text.match(pathPattern) ?? []) {
    const p = raw.replace(/[).,;:'"]+$/u, '');
    if (p.length < 4 || found.has(p.toLowerCase())) continue;
    try {
      if (existsSync(p) && statSync(p).isFile()) {
        found.set(p.toLowerCase(), { path: p, source: 'referenced' });
      }
    } catch {
      // skip
    }
  }
  return [...found.values()];
}

export function createRunner(ctx, table, { defaultPreset = '', historyLimit = 50 } = {}, signal) {
  const activeControllers = new Map();

  async function pickPreset(preferred) {
    const presets = await ctx.agentPresets.list();
    const valid = presets.filter(p => !p.broken);
    if (preferred) {
      const hit = valid.find(p => p.id === preferred);
      if (hit) return { id: hit.id, basis: `使用指定预设「${hit.name || hit.id}」` };
    }
    if (defaultPreset) {
      const hit = valid.find(p => p.id === defaultPreset);
      if (hit) return { id: hit.id, basis: `使用工作台默认预设「${hit.name || hit.id}」` };
    }
    const standard = valid.find(p => p.id === 'standard') || valid[0];
    return {
      id: standard?.id || '',
      basis: standard ? `使用系统可用预设「${standard.name || standard.id}」` : '未指定预设，使用会话默认配置',
    };
  }

  async function appendStep(runId, step) {
    return table.update(runId, prev => {
      if (!prev) return prev;
      return {
        ...prev,
        steps: [...prev.steps, { ...step, timestamp: new Date().toISOString() }],
        updatedAt: new Date().toISOString(),
      };
    });
  }

  async function executeSession(runId, { saveDeliverables = true } = {}) {
    const run = table.get(runId);
    if (!run || run.status !== 'running') return;

    const controller = new AbortController();
    activeControllers.set(runId, controller);
    const onGlobalAbort = () => controller.abort();
    signal?.addEventListener('abort', onGlobalAbort, { once: true });

    try {
      let sessionId = run.sessionId;
      if (!sessionId) {
        const sessionOptions = {
          sessionId: `session-yaml-${runId}`,
          ...(run.presetId ? { agentPreset: run.presetId } : {}),
          ...(run.workspaceId ? { workspaceId: run.workspaceId } : {}),
        };
        ({ sessionId } = await ctx.sessionController.create(sessionOptions));
        controller.signal.throwIfAborted();

        await table.update(runId, prev => ({
          ...prev,
          sessionId,
          steps: [
            ...prev.steps,
            {
              id: `step-${randomUUID().slice(0, 8)}`,
              title: '创建绑定对话',
              status: 'done',
              basis: `已在「${prev.workspaceName}」创建会话 ${sessionId}`,
              timestamp: new Date().toISOString(),
            },
          ],
          updatedAt: new Date().toISOString(),
        }));
      }

      const attachmentParts = (run.attachments || []).map(a => ({ type: 'file', receiptId: a.receiptId }));
      await ctx.sessionController.prompt(
        {
          sessionId,
          requestId: run.requestId,
          mode: 'queue',
          content: [{ type: 'text', text: run.assembledPrompt || '' }, ...attachmentParts],
        },
        controller.signal,
      );

      await appendStep(runId, {
        id: `step-${randomUUID().slice(0, 8)}`,
        title: '派发任务指令至会话',
        status: 'done',
        basis: `已提交 requestId=${run.requestId}`,
      });

      const address = { kind: 'session', sessionId };
      let turn;
      let isOurTurn = true;
      let answerText = '';
      const deliverables = [];
      let waitingReason = '';
      let waitingKind = '';
      let lastWaitSeq = -1;

      async function markWaiting(kind, reason, seq) {
        if (waitingReason === reason && lastWaitSeq === seq) return;
        waitingReason = reason;
        waitingKind = kind;
        lastWaitSeq = seq;
        await table.update(runId, prev => ({
          ...prev,
          status: 'pending_human',
          pendingKind: kind,
          pendingReason: reason,
          output: answerText,
          updatedAt: new Date().toISOString(),
          steps: [
            ...prev.steps,
            {
              id: `wait-${seq}-${randomUUID().slice(0, 4)}`,
              title: '等待人工在对话中响应',
              status: 'pending_human',
              basis: reason,
              timestamp: new Date().toISOString(),
            },
          ],
        }));
      }

      async function markRunning(seq) {
        if (!waitingReason) return;
        const cleared = waitingReason;
        waitingReason = '';
        waitingKind = '';
        await table.update(runId, prev => ({
          ...prev,
          status: 'running',
          pendingKind: undefined,
          pendingReason: undefined,
          updatedAt: new Date().toISOString(),
          steps: [
            ...prev.steps,
            {
              id: `resume-${seq}-${randomUUID().slice(0, 4)}`,
              title: '人工已响应，继续执行',
              status: 'done',
              basis: `已解除等待：${cleared}`,
              timestamp: new Date().toISOString(),
            },
          ],
        }));
      }

      for await (const frame of ctx.sessionController.follow({ address, activate: true, maxMessages: 200 }, controller.signal)) {
        let records = [frame];
        if (frame.type === 'snapshot') {
          records = frame.records || [];
        }
        for (const record of records) {
          if (record.type !== 'event') continue;
          const ev = record.event;
          const { type, data } = ev;

          if (type === 'turn/start') {
            turn = data.turn;
            isOurTurn = true;
          }

          // Interaction requests are turn-independent: surface them immediately.
          if (type === 'user-questions/request') {
            await markWaiting('input', '智能体在对话中提出了问题，等待你在对话里回答。', ev.seq);
          } else if (type === 'approval/request') {
            await markWaiting('approval', '智能体请求授权，等待你在对话中批准或拒绝。', ev.seq);
          } else if (type === 'user-questions/response' || type === 'approval/response' || type === 'approval/decision') {
            await markRunning(ev.seq);
          }

          if (turn === undefined) continue;
          if (type === 'user/message' && data.source?.rpcId !== undefined) {
            isOurTurn = data.source.rpcId === run.requestId;
          }
          if (!isOurTurn || data.turn !== turn) continue;

          if (type === 'tool/call') {
            const toolName = data.name || data.toolName || 'tool';
            if (toolName === 'ask_user_question') {
              await markWaiting('input', '智能体在对话中提出了问题，等待你在对话里回答。', ev.seq);
            }
          } else if (type === 'tool/result') {
            const toolName = data.name || data.toolName || 'tool';
            if (waitingReason) await markRunning(ev.seq);
            await appendStep(runId, {
              id: `tool-res-${ev.seq}`,
              title: `工具返回：${toolName}`,
              status: data.isError ? 'failed' : 'done',
              basis: `会话事件 seq=${ev.seq}`,
            });
          } else if (type === 'deliverables/presented' && Array.isArray(data.files)) {
            for (const f of data.files) {
              if (typeof f.path === 'string') {
                deliverables.push({ path: f.path, source: 'presented', ...(f.description ? { description: f.description } : {}) });
              }
            }
          } else if (type === 'assistant/message' && !data.interrupted) {
            const txt = (data.message?.content || [])
              .filter(p => p.type === 'text')
              .map(p => p.text)
              .join('')
              .trim();
            if (txt) {
              answerText = answerText ? `${answerText}\n\n${txt}` : txt;
              await table.update(runId, prev => ({
                ...prev,
                output: answerText,
                updatedAt: new Date().toISOString(),
              }));
            }
          } else if (type === 'turn/end') {
            const reason = data.reason || {};
            const presentedSet = new Set(deliverables.map(d => d.path.toLowerCase()));
            const referenced = saveDeliverables
              ? extractReferencedFiles(answerText).filter(f => !presentedSet.has(f.path.toLowerCase()))
              : [];
            const allDeliverables = saveDeliverables ? [...deliverables, ...referenced] : [];

            // A turn that ends while a question/approval is outstanding stays pending:
            // the conversation is waiting for the user, not finished.
            if (waitingReason) {
              await table.update(runId, prev => ({
                ...prev,
                status: 'pending_human',
                pendingReason: waitingReason,
                output: answerText,
                deliverables: allDeliverables,
                updatedAt: new Date().toISOString(),
              }));
              continue;
            }

            const completed = reason.kind === 'completed';
            await table.update(runId, prev => ({
              ...prev,
              status: completed ? 'completed' : 'failed',
              pendingReason: undefined,
              output: answerText,
              deliverables: allDeliverables,
              error: completed ? undefined : reason.error?.message || reason.message || reason.kind || '执行未完成',
              steps: [
                ...prev.steps,
                {
                  id: `end-${ev.seq}`,
                  title: completed ? '执行完成并生成输出' : '执行异常结束',
                  status: completed ? 'done' : 'failed',
                  basis: `会话事件 seq=${ev.seq} (turn/end: ${reason.kind || 'unknown'})`,
                  timestamp: new Date().toISOString(),
                },
              ],
              updatedAt: new Date().toISOString(),
            }));
            return;
          }
        }
      }
    } catch (err) {
      const cancelled = controller.signal.aborted;
      await table.update(runId, prev => {
        if (!prev) return prev;
        return {
          ...prev,
          status: cancelled ? 'cancelled' : 'failed',
          error: cancelled ? '用户已取消执行' : err?.message ?? String(err),
          steps: [
            ...prev.steps,
            {
              id: `err-${randomUUID().slice(0, 8)}`,
              title: cancelled ? '已取消' : '执行失败',
              status: 'failed',
              basis: err?.message ?? String(err),
              timestamp: new Date().toISOString(),
            },
          ],
          updatedAt: new Date().toISOString(),
        };
      });
    } finally {
      activeControllers.delete(runId);
      signal?.removeEventListener('abort', onGlobalAbort);
    }
  }

  async function trimHistory() {
    const all = Array.from(table.entries(), ([, v]) => v).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    if (all.length <= historyLimit) return;
    for (const old of all.slice(historyLimit)) {
      if (old.status !== 'running') await table.delete(old.id);
    }
  }

  async function startRun({ feature, inputs, requestedWorkspaceId = '' }) {
    const runId = randomUUID();
    const requestId = randomUUID();
    const now = new Date().toISOString();

    const workspaces = ctx.workspaceRegistry.list();
    const routing = resolveWorkspaceRouting({ workspaces, requestedWorkspaceId, feature, inputs });
    const payload = buildExecutionPayload(feature, inputs);
    const preferredPreset = feature.process.kind === 'prompt' ? feature.process.prompt.preset : feature.process.skill.preset;
    const presetInfo = await pickPreset(preferredPreset);

    const steps = [
      {
        id: 'step-input',
        title: '校验输入与过程契约',
        status: 'done',
        basis: payload.basis,
        timestamp: now,
      },
      {
        id: 'step-route-ok',
        title: `确定目标工作区：${routing.workspaceName}`,
        status: 'done',
        basis: routing.basis,
        timestamp: now,
      },
      {
        id: 'step-preset',
        title: '匹配智能体预设',
        status: 'done',
        basis: presetInfo.basis,
        timestamp: now,
      },
    ];

    const record = {
      id: runId,
      featureId: feature.id,
      featureName: feature.name,
      processKind: feature.process.kind,
      status: 'running',
      inputs: inputs || {},
      workspaceId: routing.workspaceId,
      workspaceName: routing.workspaceName,
      workspaceBasis: routing.basis,
      presetId: presetInfo.id,
      requestId,
      assembledPrompt: payload.prompt,
      steps,
      outputFormat: feature.output?.format || 'markdown',
      createdAt: now,
      updatedAt: now,
    };

    await table.put(runId, record);
    await trimHistory();
    void executeSession(runId, { saveDeliverables: feature.output?.saveDeliverables !== false });
    return record;
  }

  /**
   * Phase 1: build the run, create its bound conversation, and stop before
   * prompting. The client uploads attachments against the returned sessionId,
   * then calls executeRun — this is how the composer-style upload pipeline
   * stages images into the same conversation the run will use.
   */
  async function prepareRun({ feature, inputs, requestedWorkspaceId = '' }) {
    const runId = randomUUID();
    const requestId = randomUUID();
    const now = new Date().toISOString();

    const workspaces = ctx.workspaceRegistry.list();
    const routing = resolveWorkspaceRouting({ workspaces, requestedWorkspaceId, feature, inputs });
    const payload = buildExecutionPayload(feature, inputs);
    const preferredPreset = feature.process.kind === 'prompt' ? feature.process.prompt.preset : feature.process.skill.preset;
    const presetInfo = await pickPreset(preferredPreset);

    const steps = [
      { id: 'step-input', title: '校验输入与过程契约', status: 'done', basis: payload.basis, timestamp: now },
      { id: 'step-route-ok', title: `确定目标工作区：${routing.workspaceName}`, status: 'done', basis: routing.basis, timestamp: now },
      { id: 'step-preset', title: '匹配智能体预设', status: 'done', basis: presetInfo.basis, timestamp: now },
    ];

    const sessionOptions = {
      sessionId: `session-yaml-${runId}`,
      ...(presetInfo.id ? { agentPreset: presetInfo.id } : {}),
      ...(routing.workspaceId ? { workspaceId: routing.workspaceId } : {}),
    };
    const { sessionId } = await ctx.sessionController.create(sessionOptions);

    const record = {
      id: runId,
      featureId: feature.id,
      featureName: feature.name,
      processKind: feature.process.kind,
      status: 'running',
      inputs: inputs || {},
      workspaceId: routing.workspaceId,
      workspaceName: routing.workspaceName,
      workspaceBasis: routing.basis,
      presetId: presetInfo.id,
      requestId,
      sessionId,
      assembledPrompt: payload.prompt,
      steps: [
        ...steps,
        { id: `step-${randomUUID().slice(0, 8)}`, title: '创建绑定对话', status: 'done', basis: `已在「${routing.workspaceName}」创建会话 ${sessionId}`, timestamp: now },
      ],
      outputFormat: feature.output?.format || 'markdown',
      createdAt: now,
      updatedAt: now,
    };

    await table.put(runId, record);
    await trimHistory();
    return record;
  }

  /** Phase 2: attach staged receipts and prompt the prepared conversation. */
  async function executeRun(runId, { attachments = [] } = {}) {
    const run = table.get(runId);
    if (!run) throw new Error('运行记录不存在');
    if (attachments.length) {
      await table.update(runId, prev => ({ ...prev, attachments, updatedAt: new Date().toISOString() }));
    }
    if (run.status !== 'running') return table.get(runId);
    void executeSession(runId, { saveDeliverables: true });
    return table.get(runId);
  }

  /**
   * Resolve a pending_human run by confirming target workspace and resuming execution.
   */
  async function resolvePendingRun(runId, { workspaceId }) {
    const existing = table.get(runId);
    if (!existing) throw new Error('运行记录不存在');
    if (existing.status !== 'pending_human') return existing;

    const workspaces = ctx.workspaceRegistry.list();
    let wsName = 'DSH 未分组（默认目录）';
    if (workspaceId) {
      const found = workspaces.find(w => w.id === workspaceId);
      if (!found) throw new Error(`工作区 "${workspaceId}" 不存在`);
      wsName = found.title || found.path || found.id;
    }

    const updated = await table.update(runId, prev => ({
      ...prev,
      status: 'running',
      workspaceId: workspaceId || '',
      workspaceName: wsName,
      workspaceBasis: `人工确认推进至工作区「${wsName}」`,
      pendingReason: undefined,
      steps: [
        ...prev.steps,
        {
          id: `human-${randomUUID().slice(0, 8)}`,
          title: `人工确认工作区：${wsName}`,
          status: 'done',
          basis: `用户已确认目标工作区「${wsName}」，继续执行分发`,
          timestamp: new Date().toISOString(),
        },
      ],
      updatedAt: new Date().toISOString(),
    }));

    void executeSession(runId);
    return updated;
  }

  async function cancelRun(runId) {
    const existing = table.get(runId);
    if (!existing) throw new Error('运行记录不存在');
    activeControllers.get(runId)?.abort();
    if (existing.sessionId) {
      Promise.resolve(ctx.sessionController.cancel({ sessionId: existing.sessionId })).catch(() => {});
    }
    if (existing.status === 'running' || existing.status === 'pending_human') {
      return table.update(runId, prev => ({
        ...prev,
        status: 'cancelled',
        error: '用户已取消执行',
        updatedAt: new Date().toISOString(),
      }));
    }
    return table.get(runId);
  }

  function listRuns(featureId) {
    const all = Array.from(table.entries(), ([, v]) => v).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return featureId ? all.filter(r => r.featureId === featureId) : all;
  }

  /** Publish a live interaction the plugin UI must answer (approval or question). */
  async function publishInteraction(runId, interaction) {
    return table.update(runId, prev => {
      if (!prev) return prev;
      const kind = interaction.kind === 'approval' ? 'approval' : 'input';
      return {
        ...prev,
        status: 'pending_human',
        pendingKind: kind,
        pendingReason: interaction.kind === 'approval'
          ? `等待你在工作台确认操作「${interaction.toolName || '工具'}」${interaction.reason ? '：' + interaction.reason : ''}`
          : '等待你在工作台回答提问',
        interaction,
        updatedAt: new Date().toISOString(),
      };
    });
  }

  /** Clear a live interaction once the user answered it from the plugin UI. */
  async function settleInteraction(runId, outcome = 'answered') {
    return table.update(runId, prev => {
      if (!prev) return prev;
      return {
        ...prev,
        status: outcome === 'rejected' ? 'failed' : 'running',
        pendingKind: undefined,
        pendingReason: undefined,
        interaction: undefined,
        ...(outcome === 'rejected' ? { error: '你拒绝了该操作授权，任务已停止。' } : {}),
        updatedAt: new Date().toISOString(),
      };
    });
  }

  function getRun(runId) {
    return table.get(runId) ?? null;
  }

  /** Mark a finished run as reviewed/accepted by the user. */
  async function acceptRun(runId) {
    const existing = table.get(runId);
    if (!existing) throw new Error('运行记录不存在');
    if (existing.status !== 'completed') throw new Error('只有已完成的任务可以验收');
    return table.update(runId, prev => ({
      ...prev,
      accepted: true,
      updatedAt: new Date().toISOString(),
    }));
  }

  /** Move a run into the archive list (any status). */
  async function archiveRun(runId) {
    const existing = table.get(runId);
    if (!existing) throw new Error('运行记录不存在');
    return table.update(runId, prev => ({
      ...prev,
      archived: true,
      updatedAt: new Date().toISOString(),
    }));
  }

  /** Bring an archived run back into the task list. */
  async function unarchiveRun(runId) {
    const existing = table.get(runId);
    if (!existing) throw new Error('运行记录不存在');
    return table.update(runId, prev => ({
      ...prev,
      archived: false,
      updatedAt: new Date().toISOString(),
    }));
  }

  /**
   * Permanently remove an archived run together with its bound conversation:
   * active work is cancelled and the session is archived out of its workspace,
   * then the record is deleted. This cannot be undone from the workbench.
   */
  async function deleteRun(runId) {
    const existing = table.get(runId);
    if (!existing) throw new Error('运行记录不存在');
    activeControllers.get(runId)?.abort();
    if (existing.sessionId) {
      try {
        await ctx.sessionController?.cancel?.({ sessionId: existing.sessionId });
      } catch {
        // a dead session needs no cancel
      }
      try {
        await ctx.workspaceRegistry?.archiveSession?.(existing.sessionId, { stopActivity: true });
      } catch (err) {
        ctx.logger?.warn?.('yaml-workbench 归档会话失败（继续删除任务记录）', err);
      }
    }
    await table.delete(runId);
    return { id: runId };
  }

  /** Whether a bound conversation still exists (live agent or readable session log). */
  async function sessionAlive(sessionId) {
    if (!sessionId) return false;
    try {
      if (ctx.agents?.get?.(sessionId) !== undefined) return true;
    } catch {
      // fall through to the log probe
    }
    // Fail open: without a query service we cannot prove the session is gone,
    // so never block the user on a false negative.
    if (typeof ctx.sessionQuery?.readSession !== 'function') return true;
    try {
      const log = await ctx.sessionQuery.readSession(sessionId);
      return Boolean(log);
    } catch (error) {
      // Only a definite "not found" means lost; any other failure stays unknown.
      const text = String(error?.message ?? error);
      if (/not found|not-found|NOT_FOUND|ECONN|timeout/i.test(text)) return false;
      return true;
    }
  }

  /**
   * Reconcile runs left active by a previous Host lifetime: a run whose bound
   * conversation no longer exists cannot make progress, so it is closed with an
   * explicit reason instead of hanging as "running" forever.
   */
  async function reconcile() {
    const now = new Date().toISOString();
    for (const [, run] of Array.from(table.entries())) {
      // Repair a false "session_lost" verdict: the conversation is actually readable again.
      if (run.pendingKind === 'session_lost' && run.sessionId && await sessionAlive(run.sessionId)) {
        await table.update(run.id, prev => ({
          ...prev,
          status: prev.output ? 'completed' : 'failed',
          pendingKind: undefined,
          pendingReason: undefined,
          error: prev.output ? undefined : '任务中断且未产生输出，可重新发起。',
          updatedAt: now,
        }));
        continue;
      }

      if (run.status !== 'running' && run.status !== 'pending_human') continue;
      if (!run.sessionId) continue;
      if (run.pendingKind === 'session_lost') continue;
      const alive = await sessionAlive(run.sessionId);
      if (alive) continue;
      await table.update(run.id, prev => {
        if (!prev || prev.status === 'failed' || prev.status === 'cancelled') return prev;
        return {
          ...prev,
          status: 'failed',
          pendingKind: 'session_lost',
          pendingReason: '绑定对话已不存在（DSH 重启或会话被清理），任务无法继续。可取消或重新发起。',
          error: `session "${prev.sessionId}" not found (not attached)`,
          updatedAt: now,
          steps: [
            ...prev.steps,
            {
              id: `lost-${randomUUID().slice(0, 6)}`,
              title: '绑定对话已丢失',
              status: 'failed',
              basis: '宿主重启或会话被清理后，原会话无法再次附加；任务已终止。',
              timestamp: now,
            },
          ],
        };
      });
    }
  }

  return {
    startRun,
    prepareRun,
    executeRun,
    resolvePendingRun,
    cancelRun,
    listRuns,
    getRun,
    publishInteraction,
    settleInteraction,
    acceptRun,
    archiveRun,
    unarchiveRun,
    deleteRun,
    sessionAlive,
    reconcile,
  };
}
