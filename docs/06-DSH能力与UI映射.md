# 06 · 规范：DSH 能力 → 工作台功能映射

> 这是本仓库的**核心规范**。逐条列清：这套工作台在 **哪个区域 / 哪个动作**，**调用了 DSH 的什么能力**，
> **具体做到了什么事**，以及**在哪段代码**。形态 A / B 通用，差异列单独标注。
>
> 代码位置以真实插件为准：A = `reference/global-issue-agent/`，B = `reference/yaml-workbench/`。
> **客户端**代码在浏览器跑（`ctx.*` 为 Client 服务）；**宿主**代码在 Node 跑（`ctx.*` 为 Host 服务）。

---

## 〇、先分清三件事

1. **载入**：`package.json` 的 `dsh.bundle.patch`（`cordis.patch.yml` 插行）+ `exports['./client']` 让宿主知道这是「有客户端 UI 的插件」。
2. **挂载**：客户端 `window.__ModuleLoader__.load({ id, factory })` → 返回 `{ inject, apply }` → `apply(ctx)` 里把 UI `register` 进插槽。
3. **能力调用**：`apply`/组件里用 `ctx.slots / locale / theme / uiWorkspace / fileUpload`（Client），以及宿主 `index.js` 的 `ctx.connection / tools / storageDomain / llm / sessionController / ...`（Host）。

> ⚠️ `package.json.dsh.client.inject` 里的 `@deepseek-ai/dsh-client-ui-*` **只决定激活顺序，禁止 `require` 它们**；控件一律自己写。

---

## 一、载入与挂载

| # | DSH 能力 / 接口 | 端 | 在这里做到什么 | 关键代码 |
|---|---|---|---|---|
| 1 | `package.json` · `dsh.bundle.patch` → `cordis.patch.yml` `insert` 行 | 宿主 | 把插件作为一个 Loader 行插进 profile（启用/停用） | A `cordis.patch.yml`、B `cordis.patch.yml` |
| 2 | `package.json` · `exports['./client'] = ./client.js` + `dsh.client{platform,immediately,inject}` | 宿主 | 声明有 Web 客户端，指定入口与依赖激活顺序 | A/B `package.json` |
| 3 | `window.__ModuleLoader__.load({ id, factory(require){...} })` | 客户端 | 注册插件客户端模块；`id` 必须等于包名；返回 `{inject, apply}` | A `client.js` L1、L2477-2492；B 由 `build.mjs` banner/footer 包裹 `entry.jsx` |
| 4 | `require('react')`（宿主模块表提供） | 客户端 | 拿到 React（不打包、不重复安装） | A `client.js` L2；B `build.mjs` external |
| 5 | `ctx.effect(() => cleanup)` | Client/Host | 把注册挂到上下文，插件卸载自动清理 | A `client.js` L2481；B `entry.jsx` L20-21 |

---

## 二、布局与外观（工作台「长在哪、长什么样」）

| # | DSH 能力 / 接口 | 端 | 在这里做到什么 | 关键代码 |
|---|---|---|---|---|
| 6 | `ctx.slots.inject('main', () => ctx.slots.register({ name:'main', key:panelId }, View))` | 客户端 | **把整个工作台页面挂到主区域**：点侧栏入口后，中间主区域显示本工作台 | A `client.js` L2484；B `entry.jsx` L24 |
| 7 | `ctx.slots.register({ name:'sidebar.panellist', id, order, label:()=>t('title') }, Icon)` | 客户端 | **左侧栏出现插件入口**（图标 + 名称 + 排序 `order`），点击即打开 #6 的主区域 | A `client.js` L2485-2490（order 37）；B `entry.jsx` L25-26 |
| 8 | `ctx.locale.register(panelId, lang, dict)` | 客户端 | 注册中/英字典，供界面文案 | A `client.js` L2481（locales 对象）；B `entry.jsx` L20-21 |
| 9 | `ctx.locale.bind(panelId)` · `ctx.locale.getLocale().active` · `ctx.locale.subscribe/getSnapshot` | 客户端 | 组件内取文案 `t()`、判断当前语言、语言切换时重渲染 | A `client.js` L1485-1486、2473；B `client.jsx` 顶部 `useSyncExternalStore(ctx.locale...)` |
| 10 | `ctx.theme.getTheme()` + `ctx.on('theme/change', fn)` | 客户端 | **面板跟随宿主明暗**：B 给根节点加 `.dark` 切整套 HSL 变量；A 用 `currentColor`/透明度自动适配 | B `client.jsx` L1702-1704、L1478；A 无显式 theme 调用（CSS 自适应） |
| 11 | `ui.schema.yaml`（Host 解析）+ `FALLBACK_UI_SCHEMA` 合并 | 客户端 | **A 的布局由 YAML 声明**（左右宽度、步骤、分区），改 YAML 即改布局 | A `ui.schema.yaml`、`index.js` 读文件、`client.js` 合并 |
| 12 | `src/ui.jsx`（自带设计系统） + `src/styles.css`（`.yw-root` HSL 变量）+ `tailwind.config.mjs`（`important:'.yw-root'`） | 客户端（B） | **B 的整套视觉**：组件库、主题色、作用域隔离避免污染宿主 | B `src/ui.jsx`、`src/styles.css`、`tailwind.config.mjs` |

---

## 三、交互与跳转（用户在工作台里「点了会怎样」）

| # | DSH 能力 / 接口 | 端 | 在这里做到什么 | 关键代码 |
|---|---|---|---|---|
| 13 | `ctx.uiWorkspace.openSession(sessionId)` | 客户端 | **点任务卡/按钮，跳到该任务绑定的原生 DSH 会话**（右侧对话） | A `client.js` L1976、L2327；B `client.jsx` L726/746 |
| 14 | `ctx.uiWorkspace.pickDirectory()` | 客户端 | 新增任务时**弹宿主的目录选择器**（选根目录/工作区） | A `client.js` L1752 |
| 15 | `ctx.get('layout') ?? ctx.layout` | 客户端 | 读取/操作**三栏布局状态**（如右侧栏开合），用于内嵌预览 | A `client.js` L1996 |
| 16 | `ctx.get('sidebarRight') ?? ctx.sidebarRight` + `sidebar-documentpreview` | 客户端 | **产物文件在右侧栏内嵌预览**（Office/PDF/图片等） | A `client.js` L1966；A `package.json` inject 含 `sidebar-right`/`sidebar-documentpreview` |
| 17 | `ctx.fileUpload.upload / uploadImage` | 客户端 | **表单附件上传**并绑定到执行会话 | B `client.jsx` L374-380 |
| 18 | `ctx.on('theme/change')` / `ctx.locale.subscribe`（订阅类） | 客户端 | 宿主状态变化时**实时刷新**插件 UI（语言/主题） | B `client.jsx` L1702；A `client.js` L1485 |

---

## 四、数据与执行（工作台的「数据从哪来、提交后干什么」）

| # | DSH 能力 / 接口 | 端 | 在这里做到什么 | 关键代码 |
|---|---|---|---|---|
| 19 | `ctx.connection.fetch.register({ path, methods, requestBody:'buffered', fetch })` | 宿主 | **注册工作台自己的数据接口** `/api/<id>/v1`：GET 出列表/卡片，POST 提交/确认 | A `index.js` L1550；B `host.mjs` L344 |
| 20 | 客户端 `fetch('/api/<id>/v1')` | 客户端 | 拉列表、提交、确认（与 #19 成对） | A `client.js` api()；B `client.jsx` api() |
| 21 | `ctx.tools.register({ name, description, parameters, output, execute })` | 宿主 | **把 UI 的同一操作暴露成模型可调用的工具**（UI 与 agent 共享业务） | A `index.js` L1557 |
| 22 | `ctx.storageDomain.open(spec)` → `.table/.global` | 宿主 | **台账 / 运行记录持久化**（任务、票据、配置） | A `index.js` L427；B `host.mjs` L114 |
| 23 | `ctx.agentDefaultModel.currentSelection()` | 宿主 | **顶部"已配置模型"显示**；默认模型选择 | A `index.js` L538、L1464 |
| 24 | `ctx.llm.prepareCall / listProviders / listModels` | 宿主 | **用宿主模型做分诊/分析**（A 的提案分诊、预期产物分析） | A `index.js` L506-558 |
| 25 | `ctx.sessionController.create(options)` | 宿主 | **提交后真实创建 DSH 会话**（一个任务=一个会话） | A `index.js` L861；B `runner.mjs` L297/626 |
| 26 | `ctx.sessionController.prompt(...)` | 宿主 | **把首轮指令/表单内容下发给该会话**开始执行 | A `index.js` L757/931；B `runner.mjs` L318 |
| 27 | `ctx.sessionController.follow / state / cancel / modelCatalog` | 宿主 | **跟踪执行、读状态、取消任务**，把结果回填到卡片 | B `runner.mjs` L393/L713；A `index.js` L1357 |
| 28 | `ctx.sessionQuery.readSession(sessionId)` | 宿主 | **读取会话日志**，召回产物/结果回填 UI | A `index.js` L1358；B `runner.mjs` L840 |
| 29 | `ctx.workspaceRegistry.list / create` | 宿主 | **列/建目标工作区**（A 路由目标、B 默认工作区） | A `index.js` L441；B `host.mjs` L75 |
| 30 | `ctx.inject(deps, cb)` | 宿主 | **依赖服务存在才挂载子能力**（B 用它按需挂 tools/skills） | B `host.mjs` L375/409；B `index.js` |
| 31 | `ctx.logger.warn/error` | 宿主 | 运行期日志（不阻断 UI） | A `index.js` L437/1000/1445；B 多处 |
| 32 | `ctx.agents.get(sessionId)` | 宿主 | 判断某会话是否存活（续聊/重发前检查） | B `runner.mjs` L832 |

---

## 五、一次完整操作的能力时序

**形态 A（提交一个提案并推进）**
```
用户输入 → POST /api/<id>/v1 {action:'submit'}
  └─ 宿主 ctx.llm.prepareCall 分诊 + ctx.agentDefaultModel.currentSelection 取模型
  └─ ctx.sessionController.create + prompt 建真实会话、下发首轮
  └─ ctx.storageDomain 落台账
返回 item → 客户端更新队列
点"确认推进" → POST confirm → 会话执行 → ctx.sessionQuery.readSession 回填产物
点产物 → ctx.get('sidebarRight') 在右侧栏预览；点"打开会话" → ctx.uiWorkspace.openSession
```

**形态 B（点卡片填表提交）**
```
点卡片 → Dialog 表单（ctx.fileUpload 传附件）
提交 → POST /api/<id>/v1 {action:'submit'}
  └─ 宿主 ctx.workspaceRegistry 选/建工作区
  └─ ctx.sessionController.create + prompt 建会话执行
  └─ ctx.storageDomain 存运行记录；ctx.sessionController.follow 跟踪
任务历史 → 点"跳转到对话" → ctx.uiWorkspace.openSession
```

---

## 六、常见需求 → 该调哪条能力（速查）

| 我想…… | 调这条能力 | 对应编号 |
|---|---|---|
| 在左侧栏加插件入口 | `ctx.slots.register('sidebar.panellist', …)` | #7 |
| 做一整块主面板 | `ctx.slots.inject('main', …)` | #6 |
| 界面中英文切换 | `ctx.locale.register/bind/getLocale` | #8/#9 |
| 面板跟随明暗 | `ctx.theme.getTheme` + `ctx.on('theme/change')` | #10 |
| 加自己的数据接口 | `ctx.connection.fetch.register` + 客户端 fetch | #19/#20 |
| 提交后真正跑 Agent | `ctx.sessionController.create + prompt` | #25/#26 |
| 跳到某个会话 | `ctx.uiWorkspace.openSession` | #13 |
| 读会话结果回填 | `ctx.sessionQuery.readSession` / `sessionController.follow` | #27/#28 |
| 选/建工作区、选目录 | `ctx.workspaceRegistry.list/create`、`ctx.uiWorkspace.pickDirectory` | #29/#14 |
| 上传附件 | `ctx.fileUpload.upload / uploadImage` | #17 |
| 让模型也能触发同一操作 | `ctx.tools.register` | #21 |
| 持久化台账 | `ctx.storageDomain.open` | #22 |
| 用宿主模型做分析 | `ctx.llm.prepareCall` + `ctx.agentDefaultModel` | #23/#24 |
| 右侧栏内嵌预览产物 | `ctx.get('sidebarRight')` + `sidebar-documentpreview` | #16 |

---

## 七、铁律

1. React/ReactDOM 由宿主提供；B 不打包、A 只 `require('react')`。
2. `dsh.client.inject` 只排序，**禁止 `require` 宿主 UI 包**；控件自己写。
3. 所有注册用 `ctx.effect` 托管，卸载即清理。
4. 可见文案走 `ctx.locale`；主题跟随 `ctx.theme`。
5. `client.js` 的 `id` 必须等于 `package.json.name`。
6. 页面渲染在插槽里的 React 组件，**不要 iframe 宿主页面、不要写 `document.body`**。
