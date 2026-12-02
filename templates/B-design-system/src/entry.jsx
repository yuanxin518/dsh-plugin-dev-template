import React from 'react';
import ThemedWorkbench, { locales } from './client.jsx';

const panelId = '__PLUGIN_ID__';

function Icon(props) {
  const size = props?.size ?? 20;
  return React.createElement(
    'svg',
    { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': true },
    React.createElement('rect', { x: 3.5, y: 4, width: 17, height: 16, rx: 3.5, stroke: 'currentColor', strokeWidth: 1.6 }),
    React.createElement('path', { d: 'M8 9h8M8 12.5h5.5M8 16h6.5', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round' }),
    React.createElement('circle', { cx: 16.5, cy: 16, r: 1.5, fill: 'currentColor' }),
  );
}

// 注入的宿主能力：slots 注册插槽、locale 多语言、theme 明暗、uiWorkspace、fileUpload 附件。
export const inject = ['slots', 'locale', 'theme', 'uiWorkspace', 'fileUpload'];

export function apply(ctx) {
  ctx.effect(() => ctx.locale.register(panelId, 'en', locales.en));
  ctx.effect(() => ctx.locale.register(panelId, 'zh', locales.zh));
  const t = ctx.locale.bind(panelId);
  const View = () => React.createElement(ThemedWorkbench, { ctx, t });
  ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: panelId }, View));
  ctx.slots.inject('sidebar.panellist', () =>
    ctx.slots.register({ name: 'sidebar.panellist', id: panelId, order: 60, label: () => t('title') }, Icon),
  );
}

export default { inject, apply };
