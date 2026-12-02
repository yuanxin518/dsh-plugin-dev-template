# dsh工作台开发样例模板 · dsh-plugin-dev-template

面向 **DeepSeek Harness（DSH）** 的「插件工作台」开发样例仓库。把两种成熟的侧栏工作台 UI 形态沉淀成
**可复用骨架 + 完整范例 + 说明文档 + 一键生成脚本**，让你下一次能快速基于这两种 UI 形式产出新插件。

---

## 两种 UI 形态（本仓库的核心）

| | 形态 A · 原生分栏工作台 | 形态 B · 设计系统工作台 |
|---|---|---|
| 真实范例 | `Agent全局任务代理`（`@local/dsh-global-issue-agent`） | `功能工作台`（`@local/dsh-yaml-workbench`） |
| 构建 | **无构建**，手写单文件 `client.js` | JSX + **esbuild 构建**成 `client.js` |
| UI 生成 | `React.createElement` 手写 | JSX 组件 |
| 样式 | 内联 `<style>` + CSS 变量，**无 Tailwind** | **Tailwind + Radix/shadcn** |
| 布局来源 | `ui.schema.yaml` 声明式驱动 | 组件化 JSX（`Page`） |
| 适合 | 轻量、分栏队列、迭代快 | 交互丰富、成套组件、复杂浮层 |

> 一句话选型：**要轻、要快、布局想用 YAML 调 → 形态 A；要成套设计系统、浮层多 → 形态 B。**

---

## 目录地图

```
dsh-plugin-dev-template/
├─ README.md                     ← 你在这里
├─ docs/
│  ├─ 01-UI库与布局构成.md         ★ 共用宿主 UI 底座 + 两种布局的构成拆解（先读这篇）
│  ├─ 02-形态A-原生分栏工作台.md   布局树 + 代码映射 + 改造点
│  ├─ 03-形态B-设计系统工作台.md   构建管线 + 组件库 + 布局树 + 改造点
│  ├─ 04-快速生成新插件.md         从模板到可安装插件的分步清单 + 常见坑
│  └─ 05-宿主接口速查.md           package.json/dsh、cordis.patch、slots、locale、theme、ctx
├─ templates/
│  ├─ A-native-split/            可运行最小骨架（无业务）——形态 A
│  └─ B-design-system/           可运行最小骨架（含 build.mjs）——形态 B
├─ reference/                    两个真实插件完整源码（只读对照，含业务）
│  ├─ global-issue-agent/        → 形态 A 的现实版
│  └─ yaml-workbench/            → 形态 B 的现实版
└─ scaffold/new-plugin.mjs       一键：复制模板 + 替换标识/占位 → 新插件目录
```

---

## 5 分钟上手

```bash
# 1) 生成一个新插件（形态A 或 B）
node scaffold/new-plugin.mjs A my-panel --zh "我的面板" --en "My Panel" --out ./plugins/my-panel
# 或
node scaffold/new-plugin.mjs B my-panel --zh "我的面板" --en "My Panel" --out ./plugins/my-panel

# 2) 形态 B 额外需要构建
cd ./plugins/my-panel && pnpm install && node build.mjs

# 3) 安装：DSH → 插件(Plugins) → 添加本地目录，选择 ./plugins/my-panel
```

生成后按 `docs/04-快速生成新插件.md` 的清单接业务：改标识 → 换数据源 → 改卡片/详情 → 安装验证。

---

## 约定

- 两个 `templates/*` 是**去业务**的最小可运行骨架；`reference/*` 是真实插件的完整源码，供对照学习。
- 所有模板用一组占位符，由 `scaffold/new-plugin.mjs` 替换：
  `__PLUGIN_ID__`（英文标识，如 `my-panel`）、`__DISPLAY_ZH__`（中文名）、`__DISPLAY_EN__`（英文名）。
- 模板只是**起手**，安装前请确认 `package.json` 的 `name` 不与其他插件冲突。

---

## 许可 / 来源

内部开发样例模板。两种形态分别提炼自本机已交付的 `dsh-global-issue-agent` 与 `dsh-yaml-workbench`。
