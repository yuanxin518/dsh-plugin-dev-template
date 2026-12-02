import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const HERE = dirname(fileURLToPath(import.meta.url));

function createMiniReact(stateOverrides = {}) {
  const hookStates = new Map();
  let currentId = null;
  let hookCursor = 0;

  class Component {
    constructor(props) {
      this.props = props;
      this.state = {};
    }
    setState(partial) {
      const next = typeof partial === 'function' ? partial(this.state) : partial;
      this.state = { ...this.state, ...next };
    }
  }

  function createElement(type, props, ...children) {
    const flat = children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false && c !== true);
    const nextProps = { ...(props || {}) };
    if (flat.length === 1) nextProps.children = flat[0];
    else if (flat.length > 1) nextProps.children = flat;
    return { type, props: nextProps };
  }

  function useState(initial) {
    const key = `${currentId}:${hookCursor++}`;
    if (!hookStates.has(key)) {
      const override = stateOverrides[key];
      const val = override !== undefined
        ? override
        : (typeof initial === 'function' ? initial() : initial);
      hookStates.set(key, val);
    }
    const setter = (next) => {
      const prev = hookStates.get(key);
      hookStates.set(key, typeof next === 'function' ? next(prev) : next);
    };
    return [hookStates.get(key), setter];
  }

  function useRef(initial) {
    const key = `${currentId}:ref:${hookCursor++}`;
    if (!hookStates.has(key)) hookStates.set(key, { current: initial });
    return hookStates.get(key);
  }

  function useMemo(fn) {
    return fn();
  }

  function useEffect() {}

  function useSyncExternalStore(_sub, getSnapshot) {
    return getSnapshot();
  }

  function renderTree(node, path = 'root') {
    if (node === null || node === undefined || typeof node !== 'object') return node;
    if (Array.isArray(node)) return node.map((child, idx) => renderTree(child, `${path}[${idx}]`));
    const { type, props } = node;
    if (typeof type === 'function') {
      if (type.prototype && typeof type.prototype.render === 'function') {
        const inst = new type(props);
        try {
          return renderTree(inst.render(), `${path}/${type.name || 'Class'}`);
        } catch (err) {
          if (typeof type.getDerivedStateFromError === 'function') {
            inst.state = { ...inst.state, ...type.getDerivedStateFromError(err) };
            return renderTree(inst.render(), `${path}/${type.name || 'Class'}:err`);
          }
          throw err;
        }
      }
      const prevId = currentId;
      const prevCursor = hookCursor;
      currentId = `${path}/${type.name || 'Fn'}`;
      hookCursor = 0;
      try {
        const out = type(props);
        return renderTree(out, currentId);
      } finally {
        currentId = prevId;
        hookCursor = prevCursor;
      }
    }
    const children = props?.children;
    const renderedChildren = Array.isArray(children)
      ? children.map((child, idx) => renderTree(child, `${path}/${type}#${idx}`))
      : children !== undefined
        ? renderTree(children, `${path}/${type}#0`)
        : undefined;
    return {
      type,
      props: {
        ...props,
        ...(renderedChildren !== undefined ? { children: renderedChildren } : {}),
      },
    };
  }

  return {
    React: { Component, createElement, useEffect, useMemo, useRef, useState, useSyncExternalStore },
    renderTree,
  };
}

function findNodes(node, predicate, out = []) {
  if (!node || typeof node !== 'object') return out;
  if (Array.isArray(node)) {
    for (const item of node) findNodes(item, predicate, out);
    return out;
  }
  if (predicate(node)) out.push(node);
  if (node.props?.children) findNodes(node.props.children, predicate, out);
  return out;
}

function textContent(node) {
  if (node === null || node === undefined || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textContent).join('');
  if (typeof node === 'object') return textContent(node.props?.children || []);
  return '';
}

function loadClientModule({ React, storage = new Map() }) {
  const source = readFileSync(join(HERE, 'client.js'), 'utf8');
  let loaded = null;
  const origConsoleError = console.error;
  const sandbox = {
    window: { __ModuleLoader__: { load(entry) { loaded = entry; } } },
    console,
    document: {
      addEventListener: () => {},
      removeEventListener: () => {},
    },
    localStorage: {
      getItem: (k) => (storage.has(k) ? storage.get(k) : null),
      setItem: (k, v) => { storage.set(k, String(v)); },
      removeItem: (k) => { storage.delete(k); },
    },
    fetch: async () => ({ ok: true, json: async () => ({ issues: [], workspaces: [] }) }),
    setInterval: () => 1,
    clearInterval: () => {},
    AbortController: class { abort() {} },
    Date,
    Set,
    Map,
    Array,
    Object,
    String,
    Number,
    Boolean,
    JSON,
    Math,
    Promise,
    Error,
    RegExp,
    encodeURIComponent,
    decodeURIComponent,
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(source, sandbox, { filename: 'client.js' });
  assert.ok(loaded && loaded.id === '@local/dsh-global-issue-agent');
  assert.equal(console.error, origConsoleError, 'client.js must not monkeypatch global console.error');

  const plugin = loaded.factory((name) => {
    assert.equal(name, 'react');
    return React;
  });

  const dicts = {};
  const registeredSlots = {};
  const ctx = {
    effect: (fn) => fn(),
    get: () => undefined,
    locale: {
      register: (ns, lang, dict) => {
        dicts[lang] = dict;
        return () => {};
      },
      bind: (ns) => (key) => dicts.zh?.[key] || key,
      subscribe: () => () => {},
      getSnapshot: () => ({ active: 'zh', revision: 1 }),
      getLocale: () => ({ active: 'zh' }),
    },
    slots: {
      inject: (_key, fn) => fn(),
      register: (opts, comp) => {
        registeredSlots[opts.name] = { opts, comp };
        return () => {};
      },
    },
    uiWorkspace: { openSession: () => {}, pickDirectory: async () => null },
    layout: { selectPanel: () => {} },
  };
  plugin.apply(ctx);
  return { registeredSlots, dicts };
}

test('client.js registers main and sidebar.panellist cleanly and renders gia-shell', () => {
  const storage = new Map([
    ['global-issue-agent:draft-prompt:v1', '草稿提案内容'],
    ['global-issue-agent:attached-cards:v1', JSON.stringify([{ kind: 'artifact', type: 'word', description: '报告', name: '' }])],
  ]);
  const { React, renderTree } = createMiniReact();
  const { registeredSlots } = loadClientModule({ React, storage });

  assert.equal(registeredSlots.main?.opts?.key, 'global-issue-agent');
  assert.equal(registeredSlots['sidebar.panellist']?.opts?.id, 'global-issue-agent');

  const iconTree = renderTree(React.createElement(registeredSlots['sidebar.panellist'].comp, { size: 16 }));
  assert.equal(iconTree.type, 'svg');

  const mainTree = renderTree(React.createElement(registeredSlots.main.comp, {}));
  assert.equal(mainTree.type, 'main', 'main slot component must render <main class="gia-shell">, not false/null');
  assert.equal(mainTree.props.className, 'gia-shell');

  const topbar = findNodes(mainTree, (n) => n.type === 'header' && n.props.className === 'gia-topbar');
  assert.equal(topbar.length, 1);
  assert.ok(textContent(topbar[0]).includes('新增提案'));
  assert.ok(textContent(topbar[0]).includes('配置'));

  const forms = findNodes(mainTree, (n) => n.type === 'form' && n.props.className === 'gia-composer-dock');
  assert.equal(forms.length, 1);
  const submitButtons = findNodes(forms[0], (n) => n.type === 'button' && n.props.type === 'submit');
  assert.equal(submitButtons.length, 1, 'submit button must live inside form.gia-composer-dock');

  const restoredCards = findNodes(forms[0], (n) => n.props?.className === 'gia-attach-card');
  assert.equal(restoredCards.length, 1, 'persisted attachedCards must restore on mount');
  const textarea = findNodes(forms[0], (n) => n.type === 'textarea');
  assert.equal(textarea[textarea.length - 1].props.value, '草稿提案内容', 'persisted prompt must restore on mount');
});

test('client.js renders ConfirmCard for pending_confirm, hides run-card for completed, and keeps modals independent', () => {
  const pendingIssue = {
    id: 'ISS-1',
    title: '待确认测试',
    prompt: '生成规范文档',
    status: 'pending_confirm',
    confidence: 'high',
    decisionReason: '工作区: W1\n解释: 匹配',
    selectedWorkspace: { id: 'w1', title: 'W1', path: 'C:\\w1' },
    artifactSpec: { type: 'word', description: '报告', items: [{ name: 'out.docx', type: 'word', description: 'd' }], source: 'ai' },
    deliverables: [],
    steps: [],
    createdAt: '2026-12-01T00:00:00Z',
  };
  const completedIssue = {
    ...pendingIssue,
    id: 'ISS-2',
    title: '已完成测试',
    status: 'completed',
    deliverables: [{ path: 'C:\\w1\\out.docx', fileType: 'word', source: 'presented', matched: 'name' }],
    summary: '# 结果\n\n已完成交付。',
  };

  // Pending view: ConfirmCard + .gia-run-card visible, Settings modal opens independently via button click
  const pendingHarness = createMiniReact({
    'root/Fn/RootPanel/PluginErrorBoundary/Page:0': [pendingIssue],
    'root/Fn/RootPanel/PluginErrorBoundary/Page:1': [{ id: 'w1', title: 'W1', path: 'C:\\w1' }],
  });
  const pendingSlots = loadClientModule({ React: pendingHarness.React }).registeredSlots;
  let pendingTree = pendingHarness.renderTree(pendingHarness.React.createElement(pendingSlots.main.comp, {}));
  assert.equal(findNodes(pendingTree, (n) => n.props?.['data-confirm'] === true).length, 1);
  assert.equal(findNodes(pendingTree, (n) => n.props?.className === 'gia-run-card').length, 1);
  assert.equal(findNodes(pendingTree, (n) => n.props?.id === 'global-issue-agent-confirm-ws').length, 1);

  const settingsBtn = findNodes(pendingTree, (n) => n.type === 'button' && textContent(n) === '配置')[0];
  assert.ok(settingsBtn, 'Settings button must exist in topbar');
  settingsBtn.props.onClick();
  pendingTree = pendingHarness.renderTree(pendingHarness.React.createElement(pendingSlots.main.comp, {}));
  let dialogs = findNodes(pendingTree, (n) => n.props?.role === 'dialog');
  assert.equal(dialogs.length, 1, 'Settings modal must open independently of New Proposal modal');
  assert.equal(dialogs[0].props['aria-labelledby'], 'global-issue-agent-modal-title');

  const closeSettingsBtn = findNodes(dialogs[0], (n) => n.type === 'button' && textContent(n) === '取消')[0];
  closeSettingsBtn.props.onClick();
  const newPropBtn = findNodes(pendingTree, (n) => n.type === 'button' && textContent(n).includes('新增提案'))[0];
  assert.ok(newPropBtn, 'New proposal button must exist in topbar');
  newPropBtn.props.onClick();
  pendingTree = pendingHarness.renderTree(pendingHarness.React.createElement(pendingSlots.main.comp, {}));
  dialogs = findNodes(pendingTree, (n) => n.props?.role === 'dialog');
  assert.equal(dialogs.length, 1, 'New proposal modal must open independently');
  assert.equal(dialogs[0].props['aria-labelledby'], 'global-issue-agent-newproposal-title');

  // Completed view: .gia-run-card and ConfirmCard must be hidden
  const doneHarness = createMiniReact({
    'root/Fn/RootPanel/PluginErrorBoundary/Page:0': [completedIssue],
    'root/Fn/RootPanel/PluginErrorBoundary/Page:1': [{ id: 'w1', title: 'W1', path: 'C:\\w1' }],
  });
  const doneSlots = loadClientModule({ React: doneHarness.React }).registeredSlots;
  const doneTree = doneHarness.renderTree(doneHarness.React.createElement(doneSlots.main.comp, {}));
  assert.equal(findNodes(doneTree, (n) => n.props?.['data-confirm'] === true).length, 0);
  assert.equal(findNodes(doneTree, (n) => n.props?.className === 'gia-run-card').length, 0);
  assert.equal(findNodes(doneTree, (n) => n.props?.className === 'gia-deliv-item').length, 1);
});
