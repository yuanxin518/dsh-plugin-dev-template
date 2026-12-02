// Client 端骨架（形态A · 原生分栏工作台）
// ==================================================================
// 特点：无构建、无 JSX、无第三方组件库，只用宿主提供的 React，
//       通过 React.createElement（此处别名 h）手写界面，布局由 ui.schema.yaml 声明驱动。
// 入口约定：window.__ModuleLoader__.load({ id, factory(require){ ... return { inject, apply } } })
window.__ModuleLoader__.load({
  id: '@local/__PLUGIN_ID__',
  factory(require) {
    const { createElement: h, useEffect, useState, useSyncExternalStore } = require('react');

    const panelId = '__PLUGIN_ID__';
    const API = '/api/__PLUGIN_ID__/v1';

    // 中英双语字典（由 ctx.locale 托管）。
    const locales = {
      zh: {
        title: '__DISPLAY_ZH__',
        all: '全部',
        pending: '待办',
        running: '执行中',
        refresh: '刷新',
        empty: '暂无任务，在右侧底部输入后提交。',
        pick: '请选择一个任务查看详情与产物。',
        summary: '执行结果',
        deliver: '输出产物',
        routing: '依据与配置',
        confirm: '确认推进',
        placeholder: '描述一个新任务，回车提交…',
        submit: '提交',
      },
      en: {
        title: '__DISPLAY_EN__',
        all: 'All',
        pending: 'Pending',
        running: 'Running',
        refresh: 'Refresh',
        empty: 'No tasks yet. Submit one from the composer below.',
        pick: 'Select a task to see its details.',
        summary: 'Result',
        deliver: 'Deliverables',
        routing: 'Evidence & Config',
        confirm: 'Confirm & Run',
        placeholder: 'Describe a new task, Enter to submit…',
        submit: 'Submit',
      },
    };

    // 客户端内置的兜底布局：即使 Host 没下发 ui.schema.yaml 也能渲染。
    // 结构刻意与 ui.schema.yaml 保持一致，便于对照阅读。
    const FALLBACK_UI_SCHEMA = {
      header: { title: '__DISPLAY_ZH__', titleEn: '__DISPLAY_EN__', modelPrefix: '模型', modelPrefixEn: 'Model' },
      layout: { type: 'split-workbench', leftWidth: '360px', gap: '16px' },
      leftColumn: {
        queueCard: { title: '任务队列', titleEn: 'Queue', subtitle: '待办优先', subtitleEn: 'Pending first' },
      },
      rightColumn: {
        detailHeader: {
          accentBar: true,
          showStepper: true,
          steps: [
            { key: 'triage', label: '分诊', labelEn: 'Triage' },
            { key: 'approval', label: '审批', labelEn: 'Approval' },
            { key: 'execute', label: '执行', labelEn: 'Execute' },
            { key: 'deliver', label: '产物', labelEn: 'Deliver' },
          ],
        },
        detailSections: [
          { id: 'deliverables', title: '输出产物', titleEn: 'Deliverables', priority: 'high', defaultOpen: true },
          { id: 'summary', title: '执行结果', titleEn: 'Result', priority: 'medium', defaultOpen: true },
          { id: 'routing', title: '依据与配置', titleEn: 'Evidence', priority: 'low', defaultOpen: false },
        ],
        composerDock: { placeholder: '描述一个新任务，回车提交…', placeholderEn: 'Describe a new task…', submitLabel: '提交', submitLabelEn: 'Submit' },
      },
    };

    // 全部样式走内联 <style>，颜色用 currentColor / 透明度，自动适配宿主明暗主题。
    const css = `
.gia-shell{display:flex;flex-direction:column;height:100%;min-height:0;color:inherit;font:inherit;padding:16px;gap:12px;box-sizing:border-box}
.gia-topbar{display:flex;align-items:center;justify-content:space-between;gap:12px}
.gia-brand{display:flex;align-items:center;gap:10px;min-width:0}
.gia-brand-icon{display:inline-flex;width:30px;height:30px;align-items:center;justify-content:center;border-radius:9px;border:1px solid rgba(127,127,127,.35)}
.gia-brand h1{font-size:15px;font-weight:600;margin:0}
.gia-top-right{display:flex;align-items:center;gap:8px}
.gia-model-dot{font-size:11px;opacity:.6}
.gia-btn{font:inherit;font-size:12px;line-height:1;padding:8px 12px;border-radius:8px;border:1px solid rgba(127,127,127,.35);background:transparent;color:inherit;cursor:pointer}
.gia-btn:hover{background:rgba(127,127,127,.12)}
.gia-btn-primary{border-color:transparent;background:#4f7cff;color:#fff}
.gia-btn-primary:hover{background:#3f68e0}
.gia-btn[disabled]{opacity:.5;cursor:default}
.gia-notice{border:1px solid rgba(220,80,80,.5);background:rgba(220,80,80,.1);color:#d05050;border-radius:8px;padding:8px 12px;font-size:12px}
.gia-workbench{display:grid;grid-template-columns:var(--gia-left-width) minmax(0,1fr);gap:var(--gia-gap);min-height:0;flex:1}
.gia-left-col{min-width:0;display:flex;flex-direction:column;min-height:0}
.gia-card{border:1px solid rgba(127,127,127,.28);border-radius:12px;padding:12px;display:flex;flex-direction:column;gap:10px;min-height:0;flex:1}
.gia-pills{display:flex;gap:6px;flex-wrap:wrap}
.gia-pill{font:inherit;font-size:12px;padding:5px 10px;border-radius:999px;border:1px solid rgba(127,127,127,.3);background:transparent;color:inherit;cursor:pointer;opacity:.75}
.gia-pill.is-active{background:#4f7cff;border-color:#4f7cff;color:#fff;opacity:1}
.gia-queue{display:flex;flex-direction:column;gap:6px;overflow:auto;min-height:0}
.gia-q-item{display:flex;flex-direction:column;gap:3px;text-align:left;font:inherit;padding:9px 10px;border-radius:9px;border:1px solid rgba(127,127,127,.2);background:transparent;color:inherit;cursor:pointer}
.gia-q-item.is-active{border-color:#4f7cff;background:rgba(79,124,255,.08)}
.gia-q-title{font-size:13px;font-weight:500}
.gia-q-sub{font-size:11px;opacity:.6}
.gia-right-col{min-width:0;display:flex;flex-direction:column;gap:12px;min-height:0}
.gia-detail{flex:1;min-height:0;overflow:auto;border:1px solid rgba(127,127,127,.28);border-radius:12px;padding:16px;display:flex;flex-direction:column;gap:14px}
.gia-detail-header{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.gia-detail-title{font-size:16px;font-weight:600;margin:0}
.gia-detail-badge{font-size:11px;padding:3px 8px;border-radius:999px;border:1px solid rgba(127,127,127,.3);opacity:.8}
.gia-stepper{display:flex;gap:8px;flex-wrap:wrap}
.gia-step{font-size:12px;padding:5px 10px;border-radius:999px;border:1px solid rgba(127,127,127,.25);opacity:.55}
.gia-step.is-active{border-color:#4f7cff;color:#4f7cff;opacity:1}
.gia-section{border-top:1px solid rgba(127,127,127,.18);padding-top:10px}
.gia-section-title{font-size:13px;font-weight:600;margin:0 0 6px}
.gia-section-body{font-size:13px;opacity:.8;margin:0;white-space:pre-wrap}
.gia-composer{display:grid;grid-template-columns:1fr auto;gap:8px;align-items:end}
.gia-textarea{font:inherit;font-size:13px;resize:vertical;padding:9px 11px;border-radius:9px;border:1px solid rgba(127,127,127,.3);background:transparent;color:inherit;min-height:44px}
.gia-empty{font-size:13px;opacity:.55;padding:24px;text-align:center;margin:0}
`;

    async function api(method, body) {
      const res = await fetch(API, {
        method,
        headers: { 'content-type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      return data;
    }

    const pick = (zh, en, lang) => (lang === 'en' ? en : zh) || zh || en || '';

    function Icon({ size = 16 }) {
      return h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': true },
        h('rect', { x: 3.5, y: 4, width: 17, height: 16, rx: 3.5, stroke: 'currentColor', strokeWidth: 1.6 }),
        h('path', { d: 'M8 9h8M8 12.5h5.5M8 16h6.5', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round' }));
    }

    function Page({ ctx, t }) {
      // 订阅语言变化，切语言即重渲染。
      useSyncExternalStore((f) => ctx.locale.subscribe(f), () => ctx.locale.getSnapshot(), () => ctx.locale.getSnapshot());
      const lang = ctx.locale.getLocale().active || 'zh';

      const [schema, setSchema] = useState(FALLBACK_UI_SCHEMA);
      const [items, setItems] = useState([]);
      const [selectedId, setSelectedId] = useState('');
      const [filter, setFilter] = useState('all');
      const [prompt, setPrompt] = useState('');
      const [submitting, setSubmitting] = useState(false);
      const [error, setError] = useState('');

      async function load() {
        try {
          const data = await api('GET');
          setItems(Array.isArray(data.items) ? data.items : []);
          if (data.uiSchema && typeof data.uiSchema === 'object') setSchema(data.uiSchema);
          setSelectedId((prev) => prev || (data.items && data.items[0] ? data.items[0].id : ''));
        } catch (err) {
          setError(err.message);
        }
      }

      useEffect(() => { void load(); }, []);

      async function handleSubmit(e) {
        e.preventDefault();
        const text = prompt.trim();
        if (!text) return;
        setSubmitting(true);
        setError('');
        try {
          const data = await api('POST', { action: 'submit', prompt: text });
          setItems((prev) => [...prev, data.item]);
          setSelectedId(data.item.id);
          setPrompt('');
        } catch (err) {
          setError(err.message);
        } finally {
          setSubmitting(false);
        }
      }

      async function handleConfirm(id) {
        try {
          const data = await api('POST', { action: 'confirm', id });
          setItems((prev) => prev.map((i) => (i.id === id ? data.item : i)));
        } catch (err) {
          setError(err.message);
        }
      }

      const headerCfg = schema.header || FALLBACK_UI_SCHEMA.header;
      const layoutCfg = schema.layout || FALLBACK_UI_SCHEMA.layout;
      const queueCfg = (schema.leftColumn && schema.leftColumn.queueCard) || FALLBACK_UI_SCHEMA.leftColumn.queueCard;
      const rightCfg = schema.rightColumn || FALLBACK_UI_SCHEMA.rightColumn;
      const steps = (rightCfg.detailHeader && rightCfg.detailHeader.steps) || FALLBACK_UI_SCHEMA.rightColumn.detailHeader.steps;
      const sections = rightCfg.detailSections || FALLBACK_UI_SCHEMA.rightColumn.detailSections;

      const tabs = [
        { key: 'all', label: t('all') },
        { key: 'pending', label: t('pending') },
        { key: 'running', label: t('running') },
      ];
      const filtered = items.filter((i) => filter === 'all' || i.status === filter);
      const selected = items.find((i) => i.id === selectedId) || null;

      return h('main', {
        className: 'gia-shell',
        style: { '--gia-left-width': layoutCfg.leftWidth || '360px', '--gia-gap': layoutCfg.gap || '16px' },
      },
        h('style', null, css),

        // —— 顶部状态栏 ——
        h('header', { className: 'gia-topbar' },
          h('div', { className: 'gia-brand' },
            h('span', { className: 'gia-brand-icon' }, h(Icon)),
            h('h1', null, pick(headerCfg.title, headerCfg.titleEn, lang))),
          h('div', { className: 'gia-top-right' },
            h('span', { className: 'gia-model-dot' }, `${pick(headerCfg.modelPrefix, headerCfg.modelPrefixEn, lang)}`),
            h('button', { className: 'gia-btn', type: 'button', onClick: () => void load() }, t('refresh')))),

        error && h('div', { className: 'gia-notice', role: 'alert' }, error),

        // —— 两栏工作台：左队列 + 右详情/输入 ——
        h('div', { className: 'gia-workbench' },
          h('aside', { className: 'gia-left-col' },
            h('section', { className: 'gia-card' },
              h('div', { className: 'gia-pills', role: 'tablist' },
                tabs.map((tab) => h('button', {
                  key: tab.key, type: 'button', role: 'tab', 'aria-selected': filter === tab.key,
                  className: 'gia-pill' + (filter === tab.key ? ' is-active' : ''),
                  onClick: () => setFilter(tab.key),
                }, `${tab.label} ${items.filter((i) => tab.key === 'all' || i.status === tab.key).length}`))),
              h('div', { className: 'gia-queue' },
                filtered.length === 0
                  ? h('p', { className: 'gia-empty' }, t('empty'))
                  : filtered.map((item) => h('button', {
                    key: item.id, type: 'button',
                    className: 'gia-q-item' + (item.id === selectedId ? ' is-active' : ''),
                    onClick: () => setSelectedId(item.id),
                  },
                    h('span', { className: 'gia-q-title' }, item.title),
                    h('span', { className: 'gia-q-sub' }, item.status)))))),
          h('section', { className: 'gia-right-col' },
            selected
              ? h('div', { className: 'gia-detail' },
                h('div', { className: 'gia-detail-header' },
                  h('h2', { className: 'gia-detail-title' }, selected.title),
                  h('span', { className: 'gia-detail-badge' }, selected.status),
                  h('button', { className: 'gia-btn gia-btn-primary', type: 'button', onClick: () => void handleConfirm(selected.id) }, t('confirm'))),
                h('div', { className: 'gia-stepper' },
                  steps.map((s, idx) => h('div', { key: s.key, className: 'gia-step' + (idx === 0 ? ' is-active' : '') }, `${idx + 1}. ${pick(s.label, s.labelEn, lang)}`))),
                sections.map((sec) => h('section', { key: sec.id, className: 'gia-section' },
                  h('h3', { className: 'gia-section-title' }, pick(sec.title, sec.titleEn, lang)),
                  h('p', { className: 'gia-section-body' }, sec.id === 'summary' ? (selected.summary || '—') : '—'))))
              : h('div', { className: 'gia-empty' }, t('pick')),
            h('form', { className: 'gia-composer', onSubmit: handleSubmit },
              h('textarea', {
                className: 'gia-textarea', rows: 2, value: prompt, placeholder: t('placeholder'),
                onChange: (e) => setPrompt(e.target.value),
              }),
              h('button', { className: 'gia-btn gia-btn-primary', type: 'submit', disabled: submitting }, submitting ? '…' : t('submit'))))));
    }

    function RootPanel({ ctx }) {
      const t = ctx.locale.bind(panelId);
      return h(Page, { ctx, t });
    }

    // 插件对外导出：注入所需宿主能力，在 apply 中注册插槽。
    return {
      inject: ['slots', 'locale', 'layout'],
      apply(ctx) {
        for (const [locale, dict] of Object.entries(locales)) {
          ctx.effect(() => ctx.locale.register(panelId, locale, dict));
        }
        const t = ctx.locale.bind(panelId);
        // 主区域面板
        ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: panelId }, () => h(RootPanel, { ctx })));
        // 左侧栏入口（显示标题）
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist', id: panelId, order: 60, label: () => t('title'),
        }, Icon));
      },
    };
  },
});
