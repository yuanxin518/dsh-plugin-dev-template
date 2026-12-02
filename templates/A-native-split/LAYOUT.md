# 形态A · 原生分栏工作台 —— 布局说明（LAYOUT）

> 本文件说明这套「左右分栏工作台」的**布局结构、尺寸、状态、以及每个区域由哪条 DSH 能力驱动**。
> 现实版对照：`reference/global-issue-agent/`。骨架实现：本目录 `client.js`（配合 `ui.schema.yaml`）。

## 1. 视图总览

```
main.gia-shell  (height:100%; flex 纵向; --gia-left-width:360px; --gia-gap:16px)
├─ <style>…</style>                      内联样式
├─ header.gia-topbar                    品牌(左) + 模型标记/新增/配置(右)
├─ .gia-notice                           错误/告警条（有则显示）
└─ .gia-workbench  (display:grid)
    ├─ aside.gia-left-col   (360px)
    │   ├─ .gia-card                    ← 队列卡
    │   │   ├─ .gia-pills                [待批][执行中][已完成][全部]  带计数
    │   │   ├─ .gia-queue-head           全选待批 / 刷新 / 搜索
    │   │   └─ .gia-queue-scroll         队列项（可多选、可选中）
    │   └─ .gia-card                    ← 控制卡
    │       └─ 自动跳下一条开关 + [确认推进][重新执行]
    └─ section.gia-right-col  (1fr)
        ├─ .gia-detail                   ← 选中项时显示
        │   ├─ .gia-detail-header        标题 + 状态徽标 + 确认推进
        │   ├─ .gia-stepper              ①分诊 ②审批 ③执行 ④产物
        │   └─ .gia-section × N          输出产物/执行结果/路由依据/审计（按优先级）
        └─ form.gia-composer             textarea + 提交(生成)
```

## 2. 区域 · 职责 · 驱动能力 · 代码

| 区域 | 布局/尺寸 | 内容与交互 | 驱动它的 DSH 能力 | 代码位置 |
|---|---|---|---|---|
| 顶部栏 `header.gia-topbar` | 高约 40px，两端对齐 | 图标+标题；右侧模型标记、[新增提案]、[配置] | `ctx.locale.bind/getLocale` 文案；`ctx.agentDefaultModel.currentSelection()` 模型名 | reference `client.js` L1485/2141；宿主 `index.js` L1464 |
| 两栏容器 `.gia-workbench` | `grid: var(--gia-left-width) 1fr`，gap 16px | 左队列 / 右详情 | 纯 CSS 栅格；变量来自 `ui.schema.yaml.layout` | `client.js` L2169、css L2136 |
| 队列卡（左栏） | 360px 固定，内部滚动 | 筛选 pills、全选、搜索、队列项 | 数据来自 `GET /api/<id>/v1`；筛选/选择为本地状态 | `client.js` L2171-2229；数据 `index.js` L…… fetch |
| 控制卡（左栏） | 360px 下块 | 自动跳下一条、确认推进、重跑 | `POST` confirm；`ctx.uiWorkspace.openSession` 跳会话 | `client.js` L2327 |
| 详情区 `.gia-detail` | 1fr，可滚动 | 标题/徽标/确认 + 步骤条 + 分区 | 步骤条/分区由 `ui.schema.yaml` 声明；`ctx.get('layout')` 读三栏状态 | `client.js` L1996、2018 |
| 产物分区 | 分区内 | 产物文件列表、点击预览 | `ctx.get('sidebarRight')` + `documentpreview` 在右侧栏内嵌预览 | `client.js` L1966 |
| 底部输入坞 `form.gia-composer` | 两列 textarea+按钮 | 提交新提案 | `POST submit`；回车提交 | `client.js` L…… composer |
| 页面挂载 | — | 主区域显示本工作台 | `ctx.slots.inject('main', () => ctx.slots.register({name:'main',key:panelId}, RootPanel))` | `client.js` L2484 |
| 侧栏入口 | — | 出现插件图标+名称 | `ctx.slots.register({name:'sidebar.panellist', id, order:37, label})` | `client.js` L2485-2490 |
| 选目录（新增提案时） | — | 弹宿主编目录选择器 | `ctx.uiWorkspace.pickDirectory()` | `client.js` L1752 |

> 完整逐条能力说明见仓库 `docs/06-DSH能力与UI映射.md`。

## 3. 尺寸与栅格

- 左栏宽度 `--gia-left-width` 默认 `360px`，两栏间距 `--gia-gap` 默认 `16px`，均来自 `ui.schema.yaml.layout`，改 YAML 即改布局。
- 整体 `height:100%`、两栏各自内部 `overflow:auto`；页面本身不滚，滚动发生在队列/详情内部。
- 边框 `1px solid rgba(127,127,127,.28)`、圆角 `12px`；颜色用 `currentColor`/透明度，自动跟随宿主明暗。

## 4. 状态与数据流

```
打开面板 ──GET /api/<id>/v1──▶ { items, uiSchema } ──▶ 合并 FALLBACK_UI_SCHEMA ──▶ 渲染分栏
提交提案 ──POST {action:'submit', prompt}──▶ { item } ──▶ 追加到列表并选中
确认推进 ──POST {action:'confirm', id}──▶ { item(status:running) } ──▶ 更新该项
点"打开会话" ──ctx.uiWorkspace.openSession(sessionId)──▶ 跳原生 DSH 会话
```

## 5. 骨架 vs 真实版

| 能力 | 骨架(A-native-split) | 真实版(reference/global-issue-agent) |
|---|---|---|
| 两栏 + 步骤条 + 输入坞 | ✅ 已含 | ✅ |
| 队列筛选/选中/搜索 | ✅ 简化版 | ✅ 多选、批量确认、自动跳下一条 |
| 数据来源 | 内存台账 | `ctx.storageDomain` 持久化 + `ctx.sessionController` 真实会话 |
| 模型分析 | 无 | `ctx.llm` 分诊 + `ctx.agentDefaultModel` |
| 产物右侧预览 | 无 | `ctx.get('sidebarRight')` + documentpreview |
| 附件 | 无 | `ctx.uiWorkspace.pickDirectory` + inputFilePaths |

> 骨架保留**理想布局的骨架结构**，业务/高级能力按 `docs/06` 对应行接回 reference 用法即可。
