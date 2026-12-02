# 形态A · 原生分栏工作台 —— 详细说明

## 1. 它解决什么

给「有明确左右分栏：左边一堆条目、右边看详情并就地输入」的场景一个**零构建**起手骨架。
最贴近 `reference/global-issue-agent`：提案队列 + 详情 stepper + 底部输入坞。

## 2. 运行时链路

```
浏览器
  └─ window.__ModuleLoader__.load({ id:'@local/<id>', factory(require){ ... } })
        ├─ require('react')            # React 由宿主模块表提供，不打包
        ├─ apply(ctx)                  # ctx.slots / ctx.locale / ctx.layout
        └─ fetch('/api/<id>/v1')       # 取数据与 uiSchema
Host (index.js)
  └─ ctx.connection.fetch.register({ path:'/api/<id>/v1', ... })
        ├─ GET  -> { items, uiSchema }  # uiSchema 由 ui.schema.yaml 解析
        └─ POST -> { item }             # submit / confirm
```

## 3. 布局解剖（对照 ui.schema.yaml）

| 区域 | class | 说明 |
|---|---|---|
| 整体 | `main.gia-shell` | flex 纵向；CSS 变量 `--gia-left-width`、`--gia-gap` |
| 顶部 | `header.gia-topbar` | 品牌图标 + 标题 + 模型标记 + 刷新 |
| 分栏容器 | `.gia-workbench` | `grid-template-columns: var(--gia-left-width) minmax(0,1fr)` |
| 左栏 | `aside.gia-left-col > .gia-card` | 筛选 pills + 队列列表（可选中） |
| 右栏 | `section.gia-right-col` | `.gia-detail`（标题/徽标/确认 + stepper + 分区）+ `.gia-composer`（输入坞） |

## 4. 改造点

1. `package.json` 的 `name`、`dsh.client.inject`（按依赖的宿主 UI 包增减）。
2. `ui.schema.yaml` 的标题、分栏宽度、步骤、分区。
3. `index.js` 的数据来源（内存 → `ctx.storageDomain`/`ctx.sessionController`/`ctx.llm`）。
4. `client.js` 的卡片与详情字段渲染。
5. `locale/*.json` 与 `locales` 字典文案。

## 5. 适用 / 不适用

- 适用：轻量面板、任务/提案队列、少交互、想快速迭代、想用 YAML 调布局。
- 不适用：大量浮层（Dialog/Sheet）、复杂表格、需要成套设计系统时 → 选形态B。
