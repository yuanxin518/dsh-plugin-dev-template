# 形态B · 设计系统工作台 —— 布局说明（LAYOUT）

> 本文件说明这套「设计系统工作台」的**布局结构、尺寸、状态、以及每个区域由哪条 DSH 能力驱动**。
> 现实版对照：`reference/yaml-workbench/`。骨架实现：本目录 `src/client.jsx` + `src/ui.jsx`。

## 1. 视图总览

```
ThemedWorkbench  <div class="yw-root (+dark)">   ← ctx.theme 决定明暗；<style>{twCss}</style>
└─ <Tabs>  (flex 纵向, h-full)
   ├─ <header>  高约 64px, 两端对齐
   │   ├─ 左：图标 + 标题 + 副标题
   │   ├─ 中：TabsList  [功能卡片 n] [任务历史]
   │   └─ 右：搜索框 + 刷新 + YAML规范 + 归档
   ├─ (toast 条)
   ├─ <main>  (flex-1, overflow-auto, px-7 py-6)
   │   ├─ TabsContent "cards"     → 分类分组 + 响应式卡片网格 (1/2/3/4 列)
   │   └─ TabsContent "history"   → 阶段筛选按钮 + 任务卡片列表
   └─ <Dialog> 表单浮层 (container=portalContainer 继承主题)
       <Sheet>  规范/归档浮层
```

## 2. 区域 · 职责 · 驱动能力 · 代码

| 区域 | 布局/尺寸 | 内容与交互 | 驱动它的 DSH 能力 | 代码位置 |
|---|---|---|---|---|
| 主题根 `.yw-root` | 占满面板 | 明暗切换、注入编译后 CSS | `ctx.theme.getTheme()` + `ctx.on('theme/change')` | `client.jsx` L1702-1704、L1478 |
| 顶部栏 `header` | `border-b`, `px-7 py-4` | 标题/副标题、Tab、搜索/刷新/规范/归档 | `ctx.locale.bind` 文案 | `client.jsx` L1111 |
| Tab 切换 | `TabsList` | 卡片视图 / 历史视图 | 本地状态 | `client.jsx` L1144 |
| 卡片网格 | `grid 1/2/3/4 列`，gap 4 | 分组标题 + 可点卡片（点开表单） | 数据来自 `GET /api/<id>/v1` | `client.jsx` L1234 |
| 历史列表 | `max-w-4xl` 单列 | 阶段筛选 + 任务卡 | `GET runs`；阶段筛选本地状态 | `client.jsx` 历史 TabsContent |
| 表单浮层 `Dialog` | 居中，`container` 继承主题 | 输入/附件/工作区/提交 | `ctx.fileUpload.upload/uploadImage` 附件；`POST submit` | `client.jsx` L374-380 |
| 跳原生会话 | 任务卡按钮 | 打开该任务绑定的会话 | `ctx.uiWorkspace.openSession(sessionId)` | `client.jsx` L726/746 |
| 页面挂载 | — | 主区域显示工作台 | `ctx.slots.inject('main', register)` | `entry.jsx` L24 |
| 侧栏入口 | — | 插件图标+名称 | `ctx.slots.register({name:'sidebar.panellist', id, order:37, label})` | `entry.jsx` L25-26 |
| 工作区 | — | 默认/选择工作区 | `ctx.workspaceRegistry.list/create` | `host.mjs` L75 |

> 完整逐条能力说明见仓库 `docs/06-DSH能力与UI映射.md`。

## 3. 尺寸 / 栅格 / 主题

- 卡片网格：`grid-cols-1 → sm:2 → lg:3 → 2xl:4`，`gap-4`。
- 间距 token：页内 `px-7 py-6`，卡片内 `p-4/p-5`，圆角 `--radius(0.625rem)`。
- 主题：`.yw-root` 的 HSL 变量（`--background/--foreground/--primary/--muted/--border/--ring…`），`.yw-root.dark` 覆盖暗色；`tailwind.config.mjs` 映射成 Tailwind 颜色，`important:'.yw-root'` 作用域隔离、`preflight:false` 不污染宿主。
- 浮层：`Dialog/Sheet` 传 `container={rootRef}`，portal 后仍继承主题。

## 4. 状态与数据流

```
ThemedWorkbench ──订阅 ctx.theme/ctx.locale──▶ 决定 .dark / 文案
Page ──GET /api/<id>/v1──▶ cards ──▶ 分组渲染卡片网格
点卡片 ──▶ Dialog(表单) ──附件 ctx.fileUpload / 提交 POST submit──▶ 新增卡片 + toast
任务历史 ──▶ 阶段筛选 + 点"跳转到对话" ctx.uiWorkspace.openSession
```

## 5. 骨架 vs 真实版

| 能力 | 骨架(B-design-system) | 真实版(reference/yaml-workbench) |
|---|---|---|
| 顶部栏 + Tab + 卡片网格 + Dialog | ✅ 已含 | ✅ |
| 组件库 `ui.jsx` | ✅ 完整复用 | ✅ |
| 数据来源 | 内存台账 | `ctx.storageDomain` + `ctx.sessionController` 真实会话 |
| 附件上传 | ✅ 骨架接 `ctx.fileUpload`（示例） | ✅ 上传到执行会话 |
| 工作区选择/创建 | 简化 | `ctx.workspaceRegistry` + 默认工作区 |
| 归档 Sheet / 规范 Sheet | 简化 | ✅ 完整 |

> 骨架保留**理想布局的结构与设计系统**，业务能力按 `docs/06` 对应行接回 reference 用法即可。
