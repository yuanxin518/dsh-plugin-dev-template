# 形态B · 设计系统工作台 —— 详细说明

## 1. 它解决什么

给「交互较丰富、需要成套设计系统（卡片/浮层/表单/标签页）」的场景一个**组件化**起手骨架。
最贴近 `reference/yaml-workbench`：顶部栏 + Tab + 卡片网格/历史 + Dialog/Sheet。

## 2. 构建管线（build.mjs）

```
src/styles.css ──(tailwind CLI, important:'.yw-root', preflight off)──▶ src/tw.css
src/entry.jsx ──(esbuild: cjs / external react+react-dom / host-jsx-runtime)──▶ client.js
   └─ banner 包成 window.__ModuleLoader__.load({ id:'@local/<id>', factory(require){...} })
```

- React / ReactDOM **external**：运行时从宿主模块表取，插件不重复打包。
- `host-jsx-runtime` 插件把 JSX 编译结果映射到 `React.createElement`。
- Tailwind `important:'.yw-root'` + 关 preflight：样式全部限定在 `.yw-root` 作用域，避免污染宿主。

## 3. UI 库构成（src/ui.jsx）

| 层 | 来源 |
|---|---|
| 基础组件 | 自写的 shadcn/ui 风格封装：Button / Card* / Badge / Label / Input / Textarea / Select / Switch / Tabs* / Dialog* / Sheet* / Separator / Spinner |
| 交互原语 | `@radix-ui/react-{dialog,label,switch,tabs}`（无障碍/焦点/Escape 由 Radix 负责） |
| 变体合并 | `class-variance-authority` + `clsx` + `tailwind-merge`（`cn()`） |
| 图标 | `lucide-react` |

## 4. 布局解剖（src/client.jsx）

| 区域 | 说明 |
|---|---|
| `ThemedWorkbench` | `.yw-root` 容器；`<style>{twCss}</style>` 注入编译后的 CSS；跟随 `ctx.theme` 切换 `.dark` |
| `header` | 图标 + 标题/副标题 + `TabsList`（卡片/历史，带计数）+ 搜索/刷新/新增 |
| `main` | `cards`：按 1/2/3/4 列的响应式卡片网格；`history`：列表 |
| 浮层 | `Dialog`（表单），`container={portalContainer}` 保证继承主题 |

## 5. 改造点

1. `package.json` 的 `name`、`dsh.client.inject`、devDependencies。
2. `src/client.jsx`：数据源、卡片/历史字段、浮层内容。
3. `src/ui.jsx`：要换设计风格就改这里（全项目共用）。
4. `src/styles.css`：主题色（`--primary` 等 HSL 变量）。
5. 每次改完 `node build.mjs` 重新构建。

## 6. 适用 / 不适用

- 适用：交互丰富、需要成套组件与浮层、要一套统一视觉。
- 不适用：极简面板、零依赖诉求 → 选形态A（更轻、无构建）。
