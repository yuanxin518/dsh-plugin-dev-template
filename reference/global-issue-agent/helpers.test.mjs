import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildSessionFileAddress,
  classifyFileExtension,
  classifySessionPhase,
  extractDeliverablesFromEvents,
  filterDeliverablesBySpec,
  normalizeArtifactSpec,
  parseJsonFromLlm,
  readLatestTurnOutcome,
  readPendingApprovalFromEvents,
  readTurnOutcome,
  turnEndStatusOf,
} from './helpers.mjs';
import { parseYaml } from './yaml.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));

test('normalizeArtifactSpec normalizes word/report specs and falls back cleanly', () => {
  const spec = normalizeArtifactSpec({
    type: 'DOCX',
    extensions: ['docx', '.DOCX'],
    description: '至少包含背景、方案对比与验收标准的Word报告',
    items: [{ type: '表格', description: '功能清单表' }],
  });
  assert.equal(spec.type, 'word');
  assert.deepEqual(spec.extensions, ['.docx']);
  assert.equal(spec.source, 'ai');
  assert.equal(spec.items.length, 1);
  assert.equal(spec.items[0].type, 'excel');

  const fallback = normalizeArtifactSpec(null, '请帮我输出一份 Word 调研报告，至少包含现状与建议');
  assert.equal(fallback.type, 'word');
  assert.deepEqual(fallback.extensions, ['.docx']);
});

test('parseJsonFromLlm handles fenced JSON and throws diagnostic error on invalid output', () => {
  const parsed = parseJsonFromLlm('```json\n{"decision":"auto_dispatch","artifactSpec":{"type":"word","description":"报告"}}\n```');
  assert.equal(parsed.decision, 'auto_dispatch');
  assert.equal(parsed.artifactSpec.type, 'word');

  assert.throws(() => parseJsonFromLlm('plain invalid text'), /原始输出片段：plain invalid text/);
});

test('readTurnOutcome extracts presented, tool-written, and referenced deliverables with deduplication', () => {
  const existingFiles = new Set([
    'c:\\work\\reports\\summary.docx',
    'c:\\work\\notes\\plan.md',
    'c:\\work\\out\\chart.png',
  ]);
  const isRegularFile = (p) => existingFiles.has(p.toLowerCase());

  const events = [
    { seq: 1, type: 'turn/start', data: { turn: 1 } },
    { seq: 2, type: 'user/message', data: { source: { kind: 'user', rpcId: 'req-1' }, content: [{ type: 'text', text: 'go' }] } },
    {
      seq: 3,
      type: 'tool/call',
      data: { turn: 1, callId: 'call-1', name: 'write', arguments: JSON.stringify({ file_path: 'notes/plan.md', content: '# plan' }) },
    },
    {
      seq: 4,
      type: 'tool/result',
      data: { turn: 1, message: { isError: false, source: { callId: 'call-1' } }, meta: { path: 'C:\\work\\notes\\plan.md' } },
    },
    {
      seq: 5,
      type: 'deliverables/presented',
      data: {
        turn: 1,
        files: [
          { path: 'C:\\work\\reports\\summary.docx', description: '最终报告' },
          { path: 'C:\\work\\notes\\plan.md', description: '实现计划' },
        ],
      },
    },
    {
      seq: 6,
      type: 'assistant/message',
      data: {
        turn: 1,
        interrupted: false,
        message: {
          content: [{
            type: 'text',
            text: '已完成报告 C:\\work\\reports\\summary.docx 以及附图 C:\\work\\out\\chart.png 。',
          }],
        },
      },
    },
    { seq: 7, type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } },
  ];

  const outcome = readTurnOutcome(events, 'req-1', { cwd: 'C:\\work', isRegularFile });
  assert.equal(outcome.status, 'completed');
  assert.equal(outcome.deliverables.length, 3);
  assert.deepEqual(
    outcome.deliverables.map((d) => [d.path, d.fileType, d.source]),
    [
      ['C:\\work\\notes\\plan.md', 'markdown', 'presented'],
      ['C:\\work\\reports\\summary.docx', 'word', 'presented'],
      ['C:\\work\\out\\chart.png', 'image', 'referenced'],
    ],
  );

  const latest = readLatestTurnOutcome(events, { cwd: 'C:\\work', isRegularFile });
  assert.equal(latest.deliverables.length, 3);

  const all = extractDeliverablesFromEvents(events, { cwd: 'C:\\work', isRegularFile });
  assert.equal(all.length, 3);
});

test('buildSessionFileAddress relativizes workspace paths and preserves Windows drive colon', () => {
  assert.equal(
    buildSessionFileAddress('issue-123', 'C:\\dsh插件能力', 'C:\\dsh插件能力\\docs\\报告 1.docx'),
    'dsh-resource://file/session/issue-123/docs/%E6%8A%A5%E5%91%8A%201.docx',
  );
  assert.equal(
    buildSessionFileAddress('issue-123', 'C:\\dsh插件能力', 'C:\\.global_agent_proxy\\20261201_demo\\issue\\out.md'),
    'dsh-resource://file/session/issue-123/C:/.global_agent_proxy/20261201_demo/issue/out.md',
  );
  assert.equal(classifyFileExtension('a/b/report.DOCX'), 'word');
  assert.equal(classifyFileExtension('a/b/sheet.xlsx'), 'excel');
});

test('readTurnOutcome extracts file:/// links from assistant replies', () => {
  const isRegularFile = (p) => p.toLowerCase() === 'c:\\work\\docs\\测试 报告.docx';
  const events = [
    { seq: 1, type: 'turn/start', data: { turn: 1 } },
    { seq: 2, type: 'user/message', data: { source: { kind: 'user', rpcId: 'req-2' }, content: [{ type: 'text', text: 'report' }] } },
    {
      seq: 3,
      type: 'assistant/message',
      data: {
        turn: 1,
        interrupted: false,
        message: { content: [{ type: 'text', text: '请查看 [测试报告](file:///C:/work/docs/%E6%B5%8B%E8%AF%95%20%E6%8A%A5%E5%91%8A.docx#L10)。' }] },
      },
    },
    { seq: 4, type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } },
  ];
  const outcome = readTurnOutcome(events, 'req-2', { isRegularFile });
  assert.equal(outcome.deliverables.length, 1);
  assert.equal(outcome.deliverables[0].path, 'C:\\work\\docs\\测试 报告.docx');
  assert.equal(outcome.deliverables[0].fileType, 'word');
});

test('ui.schema.yaml parses cleanly and defines split workbench structure', () => {
  const raw = readFileSync(join(HERE, 'ui.schema.yaml'), 'utf8');
  const schema = parseYaml(raw);
  assert.equal(schema.version, 1);
  assert.equal(schema.layout.type, 'split-workbench');
  assert.equal(schema.leftColumn.queueCard.tabs.length, 4);
  assert.equal(schema.rightColumn.detailSections[0].id, 'deliverables');
  assert.equal(schema.rightColumn.detailSections[0].priority, 'high');
  assert.deepEqual(schema.rightColumn.detailSections[2].defaultOpenWhen, ['pending_human', 'failed']);
});

test('turnEndStatusOf maps the full turn/end reason enum', () => {
  assert.equal(turnEndStatusOf('completed'), 'completed');
  assert.equal(turnEndStatusOf('max-tokens'), 'completed');
  assert.equal(turnEndStatusOf('blocked'), 'waiting_human');
  assert.equal(turnEndStatusOf('aborted'), 'cancelled');
  assert.equal(turnEndStatusOf('cancelled'), 'cancelled');
  assert.equal(turnEndStatusOf('error'), 'failed');
  assert.equal(turnEndStatusOf('something-new'), 'failed');
  const outcome = readLatestTurnOutcome([
    { seq: 1, type: 'turn/start', data: { turn: 1 } },
    { seq: 2, type: 'assistant/message', data: { turn: 1, interrupted: false, message: { content: [{ type: 'text', text: 'plan ready' }] } } },
    { seq: 3, type: 'turn/end', data: { turn: 1, reason: { kind: 'blocked' } } },
  ]);
  assert.equal(outcome.status, 'waiting_human');
  assert.match(outcome.error, /等待用户决策/);
});

test('classifySessionPhase covers the official state() vocabulary', () => {
  assert.equal(classifySessionPhase({ active: true, running: false, queue: [], pendingInput: ['approval'] }, []), 'waiting_approval');
  assert.equal(classifySessionPhase({ active: true, running: false, queue: [], pendingInput: ['question'] }, []), 'waiting_question');
  assert.equal(classifySessionPhase({ active: true, running: false, queue: [], pendingInput: ['other'] }, []), 'waiting_input');
  assert.equal(classifySessionPhase({ active: true, running: true, queue: [], pendingInput: [] }, []), 'running');
  assert.equal(classifySessionPhase({ active: true, running: false, queue: [{ id: 'm' }], pendingInput: [] }, []), 'queued');
  assert.equal(classifySessionPhase({ active: true, running: false, queue: [], pendingInput: [] }, []), 'idle');
  assert.equal(classifySessionPhase({ active: false, running: false, queue: null, pendingInput: [] }, []), 'cold');
  // durable fallback: unmatched approval/asked means waiting approval even without live state
  const events = [
    { seq: 1, type: 'approval/asked', data: { approvalRequestId: 'a1', toolName: 'bash' } },
    { seq: 2, type: 'approval/decided', data: { approvalRequestId: 'a1' } },
    { seq: 3, type: 'approval/asked', data: { approvalRequestId: 'a2', toolName: 'write' } },
  ];
  assert.deepEqual(readPendingApprovalFromEvents(events), { waiting: true, toolName: 'write', reason: undefined });
  assert.equal(classifySessionPhase({ _error: new Error('down') }, events), 'waiting_approval');
  assert.equal(classifySessionPhase({ _error: new Error('down') }, [{ seq: 4, type: 'approval/decided', data: { approvalRequestId: 'a2' } }]), 'unknown');
});

test('readLatestTurnOutcome returns the newest turn with its number for follow-up detection', () => {
  const events = [
    { seq: 1, type: 'turn/start', data: { turn: 1 } },
    { seq: 2, type: 'user/message', data: { source: { kind: 'user', rpcId: 'req-1' }, content: [{ type: 'text', text: 'go' }] } },
    { seq: 3, type: 'turn/end', data: { turn: 1, reason: { kind: 'error', error: { message: 'boom' } } } },
    { seq: 4, type: 'turn/start', data: { turn: 2 } },
    { seq: 5, type: 'assistant/message', data: { turn: 2, interrupted: false, message: { content: [{ type: 'text', text: 'recovered' }] } } },
    { seq: 6, type: 'turn/end', data: { turn: 2, reason: { kind: 'completed' } } },
  ];
  const dispatch = readTurnOutcome(events, 'req-1');
  assert.equal(dispatch.turn, 1);
  assert.equal(dispatch.status, 'failed');
  const latest = readLatestTurnOutcome(events);
  assert.equal(latest.turn, 2);
  assert.equal(latest.status, 'completed');
  assert.equal(latest.summary, 'recovered');
  // follow-up exists: latest turn number is greater than the dispatched turn
  assert.ok(latest.turn > dispatch.turn);
});

test('filterDeliverablesBySpec keeps name/AI/type matches and drops unrelated files', () => {
  const spec = normalizeArtifactSpec({
    type: 'word',
    description: 'UI 规范报告',
    items: [
      { name: '插件UI设计语言规范.docx', type: 'word', description: '主报告' },
      { name: 'DesignToken速查表.md', type: 'markdown', description: '速查表' },
    ],
  }, '', 'ai');
  const collected = [
    { path: 'C:\\out\\插件UI设计语言规范.docx', fileType: 'word', source: 'presented' },
    { path: 'C:\\out\\DesignToken速查表.md', fileType: 'markdown', source: 'presented' },
    { path: 'C:\\out\\random-notes.txt', fileType: 'text', source: 'tool' },
    { path: 'C:\\out\\debug.log', fileType: 'text', source: 'referenced' },
  ];
  const filtered = filterDeliverablesBySpec(collected, spec);
  assert.equal(filtered.length, 2);
  assert.equal(filtered[0].matched, 'name');
  assert.equal(filtered[1].matched, 'name');

  // AI match: type agrees and name tokens appear in the path
  const spec2 = normalizeArtifactSpec({
    type: 'markdown',
    items: [{ name: 'AI 工作台 设计说明.md', type: 'markdown', description: '设计说明' }],
  }, '', 'ai');
  const got = filterDeliverablesBySpec(
    [{ path: 'C:\\out\\工作台-设计说明-final.md', fileType: 'markdown', source: 'tool' }],
    spec2,
  );
  assert.equal(got.length, 1);
  assert.equal(got[0].matched, 'ai');

  // nothing matched: fall back to presented outputs instead of hiding real results
  const fallback = filterDeliverablesBySpec(
    [{ path: 'C:\\out\\unrelated.bin', fileType: 'other', source: 'presented' }],
    spec,
  );
  assert.equal(fallback.length, 1);
  assert.equal(fallback[0].matched, 'presented');
});
