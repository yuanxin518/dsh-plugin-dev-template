# dsh工作台开发样例模板 · dsh-plugin-dev-template

> **本仓库的主角是「工作台的 UI 与布局」**：把两套已经跑通、效果理想的 DSH 侧栏工作台布局，
> 连同它们对 DSH 插槽/能力的调用方式，一起沉淀成可复用的样例模板。
>
> 读法：先看下面两张布局图 → 想看细节看 `docs/02`/`docs/03` → 想知道「每个区域到底调了 DSH 什么能力」看
> **[`docs/06-DSH能力与UI映射.md`](docs/06-DSH能力与UI映射.md)**（核心规范）。
>
> 另有 [`capabilities/`](capabilities/) 沉淀**可复用的单能力实现**（不是完整插件），每个能力一个中文文件夹。

---

## 一、两种工作台布局

### 布局 A · 原生分栏工作台（真实范例：Agent全局任务代理）

> 左侧「队列 + 控制卡」，右侧「详情（步骤条 + 可折叠分区）」，底部「输入坞」。无构建、纯手写、`ui.schema.yaml` 驱动。

```
┌────────────────────────────────────────────────────────────────────┐
│ [icon] Agent全局任务代理              ● 已配置模型   [新增提案] [配置] │ ← 顶部状态栏
├──────────────────────────────┬─────────────────────────────────────┤
│  提案队列  (左栏 360px)       │  详情                                │
│  [待批][执行中][已完成][全部]  │  ┌ 标题 ────────── [状态徽标] [确认推进] │
│  [全选待批] [刷新]            │  │ ① 分诊  ② 审批  ③ 执行  ④ 产物        │ ← 步骤条
│  ┌ 搜索… ────────────┐        │  ├ 输出产物      （high，默认展开）     │ ← 分区
│  │ ☐ 提案A  待批       │        │  ├ 执行结果      （medium）             │
│  │ ☐ 提案B  执行中     │        │  ├ 路由依据(YAML)（low，待批/失败展开） │
│  │   提案C  已完成     │        │  └ 原始输入与审计（low，默认收起）      │
│  └───────────────────┘        ├─────────────────────────────────────┤
│  ┌ 控制卡 ───────────┐        │  [ 输入新的全局问题或提案…  ][ 生成 ]  │ ← 底部输入坞
│  │ 审批后跳下一条  ☑   │        │                                     │
│  │ [确认推进][重新执行] │        │                                     │
│  └───────────────────┘        │                                     │
└──────────────────────────────┴─────────────────────────────────────┘
```

- 布局结构：`header 顶部栏` + `split-workbench 两栏 grid`（左 `var(--gia-left-width)` / 右 `1fr`）+ `右侧详情`（步骤条/分区/输入坞）。
- 完整说明：[`templates/A-native-split/LAYOUT.md`](templates/A-native-split/LAYOUT.md)、[`docs/02`](docs/02-形态A-原生分栏工作台.md)。

### 布局 B · 设计系统工作台（真实范例：功能工作台）

> 顶部栏 + Tab（功能卡片 / 任务历史）+ 响应式卡片网格 + Dialog/Sheet 浮层。JSX + Tailwind + Radix/shadcn，需构建。

```
┌────────────────────────────────────────────────────────────────────┐
│ [✦] 功能工作台            [功能卡片 n | 任务历史]   [搜索][刷新][YAML规范][归档] │ ← 顶部栏
│     副标题                                                          │
├────────────────────────────────────────────────────────────────────┤
│  分类：通用 (2)                                                     │
│  ┌ 卡片 ─────────┐ ┌ 卡片 ─────────┐ ┌ 卡片 ─────────┐            │
│  │ 标题     [prompt]│ │ 标题    [skill] │ │ 标题   [template]│        │ ← 卡片网格 1/2/3/4 列
│  │ 描述（line-clamp）│ │ …             │ │ …              │        │
│  │ 填写表单 →       │ │               │ │                │        │
│  └────────────────┘ └───────────────┘ └────────────────┘        │
│  ── 任务历史 Tab：阶段筛选[全部/执行中/待推进/待验收/已完成] + 任务卡片 ── │
│  ── 点卡片 → Dialog 表单（输入/附件/工作区/提交） · 归档 → Sheet 浮层 ── │
└────────────────────────────────────────────────────────────────────┘
```

- 布局结构：`ThemedWorkbench(.yw-root 明暗)` → `Tabs` → `header` + `main(卡片网格/历史列表)` + `Dialog/Sheet 浮层`。
- 完整说明：[`templates/B-design-system/LAYOUT.md`](templates/B-design-system/LAYOUT.md)、[`docs/03`](docs/03-形态B-设计系统工作台.md)。

---

## 二、每个区域调了 DSH 什么能力（规范摘要）

完整逐条表见 **[`docs/06-DSH能力与UI映射.md`](docs/06-DSH能力与UI映射.md)**。这里是骨架级摘要：

| 区域 / 行为 | 调用的 DSH 能力 | 做到什么 |
|---|---|---|
| 工作台整体挂到主区域 | `ctx.slots.inject('main', () => ctx.slots.register(...))` | 点左侧入口后，主区域显示工作台页面 |
| 左侧栏出现入口（图标+名称+排序） | `ctx.slots.register({ name:'sidebar.panellist', id, order, label }, Icon)` | 侧栏多一个插件入口 |
| 中英文案与语言切换 | `ctx.locale.register / bind / getLocale().active` | 标题、按钮、空态随语言切换 |
| 明暗主题跟随 | `ctx.theme.getTheme()` + `ctx.on('theme/change')` | 面板随宿主 light/dark |
| 数据加载/提交 | `ctx.connection.fetch.register({ path:'/api/<id>/v1', ... })` | GET 出列表、POST 提交/确认 |
| 点任务跳原会话 | `ctx.uiWorkspace.openSession(sessionId)` | 打开该任务绑定的原生 DSH 会话 |
| 选目录/工作区 | `ctx.uiWorkspace.pickDirectory()` / `ctx.workspaceRegistry.list/create` | 选根目录、列/建工作区 |
| 产物右侧预览 | `ctx.get('sidebarRight')` / `ctx.get('layout')` + documentpreview | 文件在右侧栏内嵌预览 |
| 附件上传 | `ctx.fileUpload.upload / uploadImage` | 表单附件绑定进会话 |
| 顶部"已配置模型" | `ctx.agentDefaultModel.currentSelection()` | 显示当前默认模型 |
| 提交后真实执行 | `ctx.sessionController.create / prompt / follow` | 建真实会话、下发首轮、跟踪结果 |
| 台账持久化 | `ctx.storageDomain.open(spec)` | 任务/运行记录落盘 |
| 暴露给智能体的工具 | `ctx.tools.register({ name, ... })` | UI 同一操作也可被模型调用 |

---

## 三、目录地图

```
dsh-plugin-dev-template/
├─ README.md                       ← 你在这里（布局主线）
├─ AGENTS.md                       仓库维护指南
├─ docs/
│  ├─ 01-UI库与布局构成.md          UI 库来源 + 两布局构成总纲
│  ├─ 02/03-形态A/B 解剖.md         每形态布局树 + 代码映射 + 改造点
│  ├─ 04-快速生成新插件.md          从模板到可安装插件
│  ├─ 05-宿主接口速查.md            API 清单
│  └─ 06-DSH能力与UI映射.md         ★ 规范：能力 → 做到的 UI/行为（逐条）
├─ templates/
│  ├─ A-native-split/              形态A 骨架 + LAYOUT.md（布局说明）
│  └─ B-design-system/             形态B 骨架 + LAYOUT.md（布局说明）
├─ capabilities/                    单能力实现库（每个能力一个中文文件夹）
│  ├─ README.md                     能力索引与目录约定
│  └─ 文件召回匹配/                 生成约束 + 精确召回 + AI 补充召回
├─ reference/                      两插件完整源码（布局与调用的现实版）
└─ scaffold/new-plugin.mjs         一键生成
```

---

## 四、能力库（单能力实现）

`capabilities/` 存放“不是完整插件、但可被插件复用”的单个能力。每个能力一个中文文件夹，自带 README、提示词、schema、实现、示例和 `node:test`。

| 能力 | 作用 |
|---|---|
| [文件召回匹配](capabilities/文件召回匹配/) | 生成前用预期文件名 + 类型约束模型；召回时先做名称 + 类型全匹配，再用 AI 按“至少包含 xxx、类型必须是 xxx”补充识别，最后校验缺失并生成补齐话术 |

新增能力按 [`capabilities/README.md`](capabilities/README.md) 的目录约定走；实现保持宿主无关，模型/文件/会话通过参数注入。

---

## 五、5 分钟上手

```bash
node scaffold/new-plugin.mjs A my-panel --zh "我的面板" --en "My Panel" --out ./plugins/my-panel
# 或 B： node scaffold/new-plugin.mjs B my-panel --zh "我的面板" --en "My Panel" --out ./plugins/my-panel
# B 额外构建：cd ./plugins/my-panel && pnpm install && node build.mjs
# 安装：DSH → 插件(Plugins) → 添加本地目录，选择该目录
```

生成后按 [`docs/04`](docs/04-快速生成新插件.md) 接业务；想改布局先看对应 `templates/*/LAYOUT.md` 与 `docs/06`。

> 占位符：`__PLUGIN_ID__`（英文标识）、`__DISPLAY_ZH__`（中文名）、`__DISPLAY_EN__`（英文名）。
