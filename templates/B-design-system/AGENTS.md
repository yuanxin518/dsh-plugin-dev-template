# AGENTS.md · 形态B · 设计系统工作台模板

> 本目录是「设计系统工作台」的最小可运行骨架（无业务逻辑）。用 scaffold 生成新插件后再删本说明。

## 目录职责

- `index.js`：Host 入口，`ctx.inject(['connection'], ...)` 挂载 `mountHost`。
- `src/host.mjs`：Host 数据接口（`/api/__PLUGIN_ID__/v1`）。
- `src/entry.jsx`：Client 入口，注册 locale 与 `main` / `sidebar.panellist` 插槽。
- `src/client.jsx`：页面布局（顶部栏 + Tab + 卡片网格/历史 + Dialog 浮层）。
- `src/ui.jsx`：shadcn/ui 风格组件库（Button/Card/Tabs/Dialog/Sheet/Switch…）。
- `src/styles.css`：Tailwind 源 + `.yw-root` 主题变量（明暗两套）。
- `build.mjs` / `tailwind.config.mjs`：构建管线。
- `locale/`、`icon.svg`、`docs/`。
