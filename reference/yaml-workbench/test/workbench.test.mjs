import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { ensureWorkspaceScaffold, mountHost } from '../src/host.mjs';
import { loadFeatures } from '../src/loader.mjs';
import { buildExecutionPayload, createRunner, openRunDomain, resolveWorkspaceRouting } from '../src/runner.mjs';
import { renderTemplate, validateFeature } from '../src/schema.mjs';
import { parseYaml } from '../src/yaml.mjs';

const PLUGIN_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));

test('parseYaml parses nested mappings, sequences, and block scalars', () => {
  const sample = `
version: 1
id: sample-id
inputs:
  - key: raw
    label: 内容
    type: select
    options:
      - A
      - label: B项
        value: b
process:
  kind: prompt
  prompt:
    system: |
      line 1
      line 2
    template: "hello {{raw}}"
`;
  const parsed = parseYaml(sample);
  assert.equal(parsed.version, 1);
  assert.equal(parsed.id, 'sample-id');
  assert.equal(parsed.inputs.length, 1);
  assert.equal(parsed.inputs[0].options[1].value, 'b');
  assert.match(parsed.process.prompt.system, /line 1\nline 2/);
  assert.equal(parsed.process.prompt.template, 'hello {{raw}}');
});

test('validateFeature rejects invalid process kind and missing fields', () => {
  const res = validateFeature({ version: 1, id: 'bad', name: 'Bad', process: { kind: 'unknown' } });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some(e => e.includes('process.kind')));
});

test('loadFeatures loads built-in demos and isolates broken YAML diagnostics', () => {
  const tempDir = mkdtempSync(join(tmpdir(), 'yw-test-'));
  try {
    writeFileSync(join(tempDir, 'broken.yaml'), 'version: 1\nname: broken\n', 'utf8');
    const result = loadFeatures({
      builtinDir: join(PLUGIN_ROOT, 'features'),
      extraDirs: [tempDir],
    });
    assert.ok(result.features.some(f => f.id === 'demo-prompt-polish'));
    assert.ok(result.features.some(f => f.id === 'demo-skill-triage'));
    assert.equal(result.diagnostics.length, 1);
    assert.match(result.diagnostics[0].filePath, /broken\.yaml$/);
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test('resolveWorkspaceRouting always decides: explicit workspace or DSH ungrouped fallback', () => {
  const workspaces = [
    { id: 'ws-1', title: '功能工作台', path: 'C:\\work\\功能工作台' },
    { id: 'ws-2', title: '造价分析', path: 'C:\\work\\造价分析' },
  ];
  const feature = { name: '日报整理', category: '文档', process: { kind: 'prompt' } };

  const ours = resolveWorkspaceRouting({
    workspaces,
    requestedWorkspaceId: 'ws-1',
    feature,
    inputs: {},
  });
  assert.equal(ours.decided, true);
  assert.equal(ours.workspaceId, 'ws-1');
  assert.match(ours.basis, /功能工作台/);

  const fallback = resolveWorkspaceRouting({
    workspaces,
    requestedWorkspaceId: '',
    feature,
    inputs: { raw: '随便一段输入' },
  });
  assert.equal(fallback.decided, true);
  assert.equal(fallback.workspaceId, '');
  assert.match(fallback.workspaceName, /未分组/);

  const unknown = resolveWorkspaceRouting({
    workspaces,
    requestedWorkspaceId: 'missing-id',
    feature,
    inputs: {},
  });
  assert.equal(unknown.decided, true);
  assert.equal(unknown.workspaceId, '');
});

test('renderTemplate and buildExecutionPayload assemble prompt and local skill', () => {
  assert.equal(renderTemplate('Hi {{name}}', { name: 'Alice' }), 'Hi Alice');
  const loaded = loadFeatures({ builtinDir: join(PLUGIN_ROOT, 'features') });
  const skillFeat = loaded.features.find(f => f.id === 'demo-skill-triage');
  assert.ok(skillFeat);
  const payload = buildExecutionPayload(skillFeat, { requirement: '搭建工作台', goal: '上线初版' });
  assert.match(payload.prompt, /搭建工作台/);
  assert.match(payload.basis, /SKILL\.md/);
});

test('runner reconciles runs whose bound conversation disappeared', async () => {
  const domain = await openRunDomain(null);
  const table = domain.table('runs');
  const ctx = {
    agents: { get: () => undefined },
    sessionQuery: { readSession: async () => { throw new Error('not found'); } },
    workspaceRegistry: { list: () => [] },
    agentPresets: { list: async () => [{ id: 'standard', name: '标准', broken: false }] },
    sessionController: {
      create: async () => ({ sessionId: 's-x' }),
      prompt: async () => {},
      follow: async function* () {},
      cancel: async () => {},
    },
    logger: { warn() {} },
  };
  const runner = createRunner(ctx, table, {}, new AbortController().signal);

  const base = {
    featureId: 'f', featureName: 'F', processKind: 'prompt', inputs: {},
    workspaceId: '', workspaceName: 'W', workspaceBasis: 'b', presetId: 'standard',
    requestId: 'r', assembledPrompt: 'p', steps: [], outputFormat: 'markdown',
    createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
  };

  await table.put('run-stuck', { ...base, id: 'run-stuck', status: 'running', sessionId: 'session-lost' });
  await table.put('run-ok', { ...base, id: 'run-ok', status: 'completed', sessionId: 'session-ok' });

  assert.equal(await runner.sessionAlive('session-lost'), false);
  await runner.reconcile();

  const stuck = runner.getRun('run-stuck');
  assert.equal(stuck.status, 'failed');
  assert.equal(stuck.pendingKind, 'session_lost');
  assert.match(stuck.error, /not found \(not attached\)/);

  // A completed run is never rewritten by reconciliation.
  assert.equal(runner.getRun('run-ok').status, 'completed');
});

test('cancel_run accepts a run whose conversation is gone', async () => {
  const domain = await openRunDomain(null);
  const table = domain.table('runs');
  const ctx = {
    agents: { get: () => undefined },
    sessionQuery: { readSession: async () => { throw new Error('not found'); } },
    workspaceRegistry: { list: () => [] },
    agentPresets: { list: async () => [] },
    sessionController: { cancel: async () => {} },
    logger: { warn() {} },
  };
  const runner = createRunner(ctx, table, {}, new AbortController().signal);
  await table.put('run-lost', {
    id: 'run-lost', featureId: 'f', featureName: 'F', processKind: 'prompt', inputs: {},
    workspaceId: '', workspaceName: 'W', workspaceBasis: 'b', requestId: 'r', assembledPrompt: 'p',
    steps: [], outputFormat: 'markdown', sessionId: 'session-gone', status: 'pending_human',
    pendingKind: 'session_lost', pendingReason: 'lost',
    createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
  });
  const cancelled = await runner.cancelRun('run-lost');
  assert.equal(cancelled.status, 'cancelled');
  assert.match(cancelled.error, /取消/);
});

test('acceptRun moves a completed run from pending review to accepted', async () => {
  const domain = await openRunDomain(null);
  const table = domain.table('runs');
  const ctx = {
    workspaceRegistry: { list: () => [] },
    agentPresets: { list: async () => [] },
    agents: { get: () => undefined },
    sessionQuery: { readSession: async () => { throw new Error('not found'); } },
    sessionController: { cancel: async () => {} },
    logger: { warn() {} },
  };
  const runner = createRunner(ctx, table, {}, new AbortController().signal);
  const now = new Date().toISOString();
  await table.put('run-done', {
    id: 'run-done', featureId: 'f', featureName: 'F', processKind: 'prompt', inputs: {},
    workspaceId: '', workspaceName: 'W', workspaceBasis: 'b', requestId: 'r', assembledPrompt: 'p',
    steps: [], outputFormat: 'markdown', status: 'completed', sessionId: 's', output: 'ok',
    createdAt: now, updatedAt: now,
  });

  const accepted = await runner.acceptRun('run-done');
  assert.equal(accepted.accepted, true);
  assert.equal(runner.getRun('run-done').accepted, true);

  // Only completed runs can be accepted.
  await table.put('run-live', {
    id: 'run-live', featureId: 'f', featureName: 'F', processKind: 'prompt', inputs: {},
    workspaceId: '', workspaceName: 'W', workspaceBasis: 'b', requestId: 'r', assembledPrompt: 'p',
    steps: [], outputFormat: 'markdown', status: 'running',
    createdAt: now, updatedAt: now,
  });
  await assert.rejects(() => runner.acceptRun('run-live'), /已完成/);
});

test('archive / unarchive / delete manage the archive list', async () => {
  const domain = await openRunDomain(null);
  const table = domain.table('runs');
  const archivedSessions = [];
  const ctx = {
    workspaceRegistry: {
      list: () => [],
      archiveSession: async (id, opts) => { archivedSessions.push({ id, opts }); },
    },
    agentPresets: { list: async () => [] },
    agents: { get: () => undefined },
    sessionQuery: { readSession: async () => { throw new Error('not found'); } },
    sessionController: { cancel: async () => {} },
    logger: { warn() {} },
  };
  const runner = createRunner(ctx, table, {}, new AbortController().signal);
  const now = new Date().toISOString();
  const base = {
    featureId: 'f', featureName: 'F', processKind: 'prompt', inputs: {},
    workspaceId: '', workspaceName: 'W', workspaceBasis: 'b', requestId: 'r', assembledPrompt: 'p',
    steps: [], outputFormat: 'markdown', createdAt: now, updatedAt: now,
  };
  await table.put('run-a', { ...base, id: 'run-a', status: 'completed', sessionId: 's-a' });

  // Any status can be archived.
  await runner.archiveRun('run-a');
  assert.equal(runner.getRun('run-a').archived, true);
  assert.equal(runner.listRuns().filter(r => !r.archived).length, 0);

  await runner.unarchiveRun('run-a');
  assert.equal(runner.getRun('run-a').archived, false);

  // Deleting removes the record and archives the bound conversation.
  const removed = await runner.deleteRun('run-a');
  assert.equal(removed.id, 'run-a');
  assert.equal(runner.getRun('run-a'), null);
  assert.deepEqual(archivedSessions, [{ id: 's-a', opts: { stopActivity: true } }]);
});

test('sessionAlive fails open when no query service is injected', async () => {
  const domain = await openRunDomain(null);
  const table = domain.table('runs');
  const ctx = {
    // No agents / sessionQuery injected — must NOT report every session as lost.
    workspaceRegistry: { list: () => [] },
    agentPresets: { list: async () => [] },
    sessionController: { cancel: async () => {} },
    logger: { warn() {} },
  };
  const runner = createRunner(ctx, table, {}, new AbortController().signal);
  assert.equal(await runner.sessionAlive('session-any'), true);

  // A healthy-looking run must survive reconcile rather than being marked lost.
  await table.put('run-live', {
    id: 'run-live', featureId: 'f', featureName: 'F', processKind: 'prompt', inputs: {},
    workspaceId: '', workspaceName: 'W', workspaceBasis: 'b', requestId: 'r', assembledPrompt: 'p',
    steps: [], outputFormat: 'markdown', status: 'running', sessionId: 'session-any',
    createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
  });
  await runner.reconcile();
  assert.equal(runner.getRun('run-live').status, 'running');
});

test('reconcile repairs a false session_lost verdict when the session is alive', async () => {
  const domain = await openRunDomain(null);
  const table = domain.table('runs');
  const ctx = {
    agents: { get: () => ({ id: 's-ok' }) },
    sessionQuery: { readSession: async () => ({ events: [] }) },
    workspaceRegistry: { list: () => [] },
    agentPresets: { list: async () => [] },
    sessionController: { cancel: async () => {} },
    logger: { warn() {} },
  };
  const runner = createRunner(ctx, table, {}, new AbortController().signal);
  await table.put('run-fixed', {
    id: 'run-fixed', featureId: 'f', featureName: 'F', processKind: 'prompt', inputs: {},
    workspaceId: '', workspaceName: 'W', workspaceBasis: 'b', requestId: 'r', assembledPrompt: 'p',
    steps: [], outputFormat: 'markdown', status: 'failed', sessionId: 's-ok',
    pendingKind: 'session_lost', pendingReason: 'lost', output: '结果',
    createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
  });
  await runner.reconcile();
  const fixed = runner.getRun('run-fixed');
  assert.equal(fixed.status, 'completed');
  assert.equal(fixed.pendingKind, undefined);
});

test('models / select_model read ctx.llm and persist the default selection', async () => {
  let route = null;
  let saved = null;
  const mockCtx = {
    connection: { fetch: { register(r) { route = r; return () => {}; } } },
    storageDomain: {},
    workspaceRegistry: { list: () => [], create: async (path, title) => ({ id: 'ws', title, path }) },
    agentPresets: { list: async () => [] },
    sessionController: { create: async () => ({ sessionId: 's' }), prompt: async () => {}, follow: async function* () {}, cancel: async () => {} },
    agents: { get: () => undefined },
    sessionQuery: { readSession: async () => ({ events: [] }) },
    get(name) {
      if (name === 'llm') {
        return {
          listProviders: () => [{ id: 'deepseek', name: 'DeepSeek' }],
          listModels: async () => [{ id: 'chat', name: 'Chat' }, { id: 'reasoner', name: 'Reasoner' }],
          resolveModelInfo: async (provider, model) => ({ provider, id: model, name: model }),
        };
      }
      if (name === 'agentDefaultModel') {
        return {
          currentSelection: () => saved ?? { provider: 'deepseek', model: 'chat' },
          saveSelection: async next => { saved = next; },
        };
      }
      return undefined;
    },
    inject() {},
  };
  const unmount = mountHost(mockCtx, {});
  try {
    const listRes = await route.fetch(new Request('http://dsh.internal/api/yaml-workbench/v1?action=models'));
    const listData = await listRes.json();
    assert.equal(listData.current.model, 'chat');
    assert.equal(listData.providers[0].models.length, 2);

    const selRes = await route.fetch(new Request('http://dsh.internal/api/yaml-workbench/v1', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'select_model', provider: 'deepseek', model: 'reasoner' }),
    }));
    const selData = await selRes.json();
    assert.equal(selData.current.model, 'reasoner');
    assert.deepEqual(saved, { provider: 'deepseek', model: 'reasoner' });
  } finally {
    unmount();
  }
});

test('prepare_run then execute_run sends staged image attachments with the prompt', async () => {
  let route = null;
  const prompts = [];
  const mockCtx = {
    connection: { fetch: { register(r) { route = r; return () => {}; } } },
    storageDomain: {},
    workspaceRegistry: { list: () => [], create: async (path, title) => ({ id: 'ws', title, path }) },
    agentPresets: { list: async () => [] },
    sessionController: {
      create: async () => ({ sessionId: 'session-img' }),
      prompt: async req => { prompts.push(req); },
      follow: async function* () {},
      cancel: async () => {},
    },
    agents: { get: () => undefined },
    sessionQuery: { readSession: async () => ({ events: [] }) },
    get() { return undefined; },
    inject() {},
  };
  const unmount = mountHost(mockCtx, {});
  try {
    const prepRes = await route.fetch(new Request('http://dsh.internal/api/yaml-workbench/v1', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'prepare_run', featureId: 'demo-prompt-polish', inputs: { raw_notes: '看图' } }),
    }));
    const prep = await prepRes.json();
    assert.equal(prep.sessionId, 'session-img');
    assert.equal(prep.run.sessionId, 'session-img');

    const execRes = await route.fetch(new Request('http://dsh.internal/api/yaml-workbench/v1', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        action: 'execute_run',
        runId: prep.run.id,
        attachments: [{ receiptId: 'r-1', name: 'shot.png', kind: 'image' }],
      }),
    }));
    assert.equal(execRes.status, 200);
    await new Promise(r => setTimeout(r, 60));
    assert.equal(prompts.length, 1);
    const content = prompts[0].content;
    assert.equal(content[0].type, 'text');
    assert.deepEqual(content[1], { type: 'file', receiptId: 'r-1' });
  } finally {
    unmount();
  }
});

test('interaction bridge forwards approvals and questions to the plugin UI', async () => {
  let route = null;
  const events = {};
  const mockCtx = {
    connection: { fetch: { register(r) { route = r; return () => {}; } } },
    storageDomain: {},
    workspaceRegistry: { list: () => [], create: async (p, t) => ({ id: 'w', title: t, path: p }) },
    agentPresets: { list: async () => [] },
    sessionController: { create: async () => ({ sessionId: 's' }), prompt: async () => {}, follow: async function* () {}, cancel: async () => {} },
    agents: { get: () => undefined },
    sessionQuery: { readSession: async () => ({ events: [] }) },
    get: () => undefined,
    inject() {},
    on(name, fn) { events[name] = fn; return () => {}; },
  };
  const unmount = mountHost(mockCtx, {});
  try {
    const post = body => route.fetch(new Request('http://dsh.internal/api/yaml-workbench/v1', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
    })).then(r => r.json());

    const prep = await post({ action: 'prepare_run', featureId: 'demo-prompt-polish', inputs: { raw_notes: 'x' } });
    const runId = prep.run.id;

    const handlers = {};
    const agent = {
      id: `session-yaml-${runId}`,
      ctx: { effect(fn) { fn(); return () => {}; }, on(name, fn) { handlers[name] = fn; return () => {}; } },
    };
    events['agent/created']({ agent, source: 'user' });

    // Approval: surfaced as a plugin-side card, resolved by the UI decision.
    const approvalPromise = handlers['approval/request']({ toolName: 'bash', reason: '需要写文件' });
    await new Promise(r => setTimeout(r, 20));
    let run = (await route.fetch(new Request(`http://dsh.internal/api/yaml-workbench/v1?action=run&runId=${runId}`))).json();
    run = await run;
    assert.equal(run.run.status, 'pending_human');
    assert.equal(run.run.interaction.kind, 'approval');
    assert.equal(run.run.interaction.toolName, 'bash');
    const answered = await post({
      action: 'answer_interaction', runId,
      interactionId: run.run.interaction.id, decision: 'approve',
    });
    assert.equal(answered.ok, true);
    assert.equal(await approvalPromise, 'allowed-once');

    // Question: options + custom text come back as the structured answer batch.
    const questionPromise = handlers['user-questions/request']({
      questions: [{ id: 'q1', question: '用哪份数据？', options: [{ label: 'A表' }, { label: 'B表' }] }],
    });
    await new Promise(r => setTimeout(r, 20));
    run = await (await route.fetch(new Request(`http://dsh.internal/api/yaml-workbench/v1?action=run&runId=${runId}`))).json();
    assert.equal(run.run.interaction.kind, 'question');
    await post({
      action: 'answer_interaction', runId,
      interactionId: run.run.interaction.id,
      answers: [{ id: 'q1', selected: ['A表'], custom: '按A表统计' }],
    });
    assert.deepEqual(await questionPromise, { answers: [{ id: 'q1', selected: ['A表'], custom: '按A表统计' }] });
  } finally {
    unmount();
  }
});

test('ensureWorkspaceScaffold creates AGENTS.md, notes, docs, and issue folders', () => {  const tempDir = mkdtempSync(join(tmpdir(), 'yw-scaffold-'));
  try {
    ensureWorkspaceScaffold(tempDir);
    assert.ok(existsSync(join(tempDir, 'AGENTS.md')));
    assert.ok(existsSync(join(tempDir, 'notes')));
    assert.ok(existsSync(join(tempDir, 'docs')));
    assert.ok(existsSync(join(tempDir, 'issue')));
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test('mountHost registers exact fetch route, tool, and skill and serves features/spec/runs', async () => {
  let registeredRoute = null;
  let registeredTool = null;
  let registeredSkill = null;
  const mockCtx = {
    connection: {
      fetch: {
        register(route) {
          registeredRoute = route;
          return () => {
            registeredRoute = null;
          };
        },
      },
    },
    storageDomain: {},
    workspaceRegistry: {
      list: () => [{ id: 'ws-a', title: '测试工作区', path: 'C:\\work\\test' }],
      create: async (path, title) => ({ id: 'ws-a', title, path }),
    },
    agentPresets: {
      list: async () => [{ id: 'standard', name: '标准', broken: false }],
    },
    sessionController: {
      create: async () => ({ sessionId: 's-1' }),
      prompt: async () => {},
      follow: async function* () {},
      cancel: async () => {},
    },
    inject(deps, cb) {
      if (deps.includes('tools')) {
        cb({
          tools: {
            register(def) {
              registeredTool = def;
              return () => {};
            },
          },
        });
      }
      if (deps.includes('skills')) {
        cb({
          skills: {
            register(def) {
              registeredSkill = def;
              return () => {};
            },
          },
        });
      }
    },
  };

  const unmount = mountHost(mockCtx, {});
  try {
    assert.ok(registeredRoute);
    assert.equal(registeredRoute.path, '/api/yaml-workbench/v1');
    assert.ok(registeredTool);
    assert.equal(registeredTool.name, 'yaml_workbench');
    assert.ok(registeredSkill);
    assert.equal(registeredSkill.name, 'yaml-feature-spec');

    const resFeatures = await registeredRoute.fetch(new Request('http://dsh.internal/api/yaml-workbench/v1?action=features'));
    assert.equal(resFeatures.status, 200);
    const data = await resFeatures.json();
    assert.ok(data.features.some(f => f.id === 'demo-prompt-polish'));
    assert.ok(data.defaultWorkspace);

    const resRun = await registeredRoute.fetch(
      new Request('http://dsh.internal/api/yaml-workbench/v1', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          action: 'run_feature',
          featureId: 'demo-prompt-polish',
          inputs: { raw_notes: '今天完成了插件联调' },
        }),
      }),
    );
    assert.equal(resRun.status, 200);
    const runData = await resRun.json();
    assert.equal(runData.run.status, 'running');
    assert.equal(runData.run.workspaceId, 'ws-a');
    assert.match(runData.run.workspaceBasis, /测试工作区/);

    // session_status fails open when no query service can prove the session is gone,
    // so a healthy conversation is never blocked from opening.
    const resStatus = await registeredRoute.fetch(
      new Request(`http://dsh.internal/api/yaml-workbench/v1?action=session_status&runId=${encodeURIComponent(runData.run.id)}`),
    );
    assert.equal(resStatus.status, 200);
    const statusData = await resStatus.json();
    assert.equal(statusData.alive, true);

    // cancel_run still closes a run on demand.
    const resCancel = await registeredRoute.fetch(
      new Request('http://dsh.internal/api/yaml-workbench/v1', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'cancel_run', runId: runData.run.id }),
      }),
    );
    assert.equal(resCancel.status, 200);
    const cancelData = await resCancel.json();
    assert.equal(cancelData.run.status, 'cancelled');
  } finally {
    unmount();
  }
});
