// Smoke-load client.js in a VM with mocked browser globals; run factory + apply
// AND verify View() & Icon() return valid elements without calling hooks during apply().
const fs = require('fs');
const vm = require('vm');

const registrations = [];
const effects = [];
let rendering = false;
const guardHook = name => (...args) => {
  if (!rendering) throw new Error(`Invalid hook call: ${name} called outside component render`);
  return name === 'useState' ? [typeof args[0] === 'function' ? args[0]() : args[0], () => {}]
    : name === 'useMemo' ? args[0]()
      : name === 'useRef' ? { current: args[0] }
        : name === 'useSyncExternalStore' ? args[1]()
          : undefined;
};

const sandbox = {
  window: { __ModuleLoader__: { load(def) { sandbox.__def = def; } } },
  document: { createElement: () => ({ style: {}, select: () => {} }), body: { appendChild() {}, removeChild() {} }, head: { appendChild() {} } },
  navigator: {},
  setTimeout, clearTimeout, setInterval, clearInterval,
  console,
  fetch: async () => ({ ok: true, json: async () => ({ features: [], runs: [] }) }),
};
sandbox.globalThis = sandbox;
vm.createContext(sandbox);

const code = fs.readFileSync('client.js', 'utf8');
vm.runInContext(code, sandbox, { filename: 'client.js' });

const def = sandbox.__def;
if (!def) throw new Error('module never registered');
console.log('module id:', def.id);

const react = {
  Fragment: Symbol('Fragment'),
  createElement: (type, props, ...children) => ({ type, props, children }),
  createContext: defaultValue => ({ Provider: ({ children }) => children, Consumer: () => null, _currentValue: defaultValue }),
  forwardRef: render => ({ render, $$mock: 'forwardRef' }),
  memo: comp => ({ comp, $$mock: 'memo' }),
  useCallback: fn => fn,
  useContext: ctx => ctx?._currentValue,
  useEffect: guardHook('useEffect'),
  useId: () => 'id-1',
  useLayoutEffect: guardHook('useLayoutEffect'),
  useMemo: guardHook('useMemo'),
  useRef: guardHook('useRef'),
  useState: guardHook('useState'),
  useSyncExternalStore: guardHook('useSyncExternalStore'),
};
const reactDom = {
  createPortal: el => el,
  flushSync: fn => fn(),
};
const requireMock = name => {
  if (name === 'react') return react;
  if (name === 'react-dom') return reactDom;
  throw new Error('unexpected require: ' + name);
};

const mod = def.factory(requireMock);
console.log('inject:', mod.inject);

const ctx = {
  effect(fn) { effects.push(fn); return () => {}; },
  on() { return () => {}; },
  locale: {
    register() { return () => {}; },
    bind() { return (k, vars) => (vars ? k.replace(/\{(\w+)\}/g, (_, v) => vars[v]) : k); },
    subscribe() { return () => {}; },
    getSnapshot() { return {}; },
    getLocale() { return { id: 'zh' }; },
  },
  theme: {
    getTheme() { return { active: { colorScheme: 'light' } }; },
  },
  slots: {
    inject(owner, cb) { registrations.push({ owner, cb }); cb(); },
    register(decl, content) { registrations.push({ decl, content }); return () => {}; },
  },
  uiWorkspace: { openSession() {} },
};

mod.apply(ctx);
const slotEntries = registrations.filter(x => x.decl);
console.log('apply OK; slot registrations:', slotEntries.length, '; effects:', effects.length);
for (const r of slotEntries) {
  console.log('  slot:', r.decl.name, r.decl.key || r.decl.id || '');
  if (typeof r.content === 'function') {
    rendering = true;
    const el = r.content({});
    rendering = false;
    if (!el) throw new Error(`slot ${r.decl.name} component returned falsy`);
    if (r.decl.name === 'main' && typeof el.type === 'function') {
      rendering = true;
      const inner = el.type(el.props);
      rendering = false;
      console.log('  main inner element:', inner && inner.type);
    }
  }
}
