# AGENTS.md · dsh工作台开发样例模板（仓库维护指南）

> 本仓库把两种 DSH 插件工作台 UI 形态沉淀为「可复用骨架 + 完整范例 + 文档 + 生成脚本」，
> 并用 `capabilities/` 沉淀可复用的单能力实现。
> 后续维护请守这份约定；改动后同步更新本文与相关 docs。

## 1. 维护结构（顶层职责）

| 路径 | 职责 | 维护要点 |
|---|---|---|
| `docs/` | 说明文档 | `01` 是 UI 库与布局构成总纲；`06` 是「DSH 能力 → 做到的 UI/行为」逐条规范（改能力调用必须同步）；改布局/库就改 `01` |
| `templates/A-native-split/` | 形态A 最小骨架（无业务） | 保持**零构建、零第三方依赖**；只留布局骨架 |
| `templates/B-design-system/` | 形态B 最小骨架 | 保持**可 `pnpm i && node build.mjs` 构建**；`ui.jsx`/`styles.css` 是可复用设计系统 |
| `reference/global-issue-agent/` | 形态A 真实源码快照（只读对照） | 上游真实插件变更时重新同步（见 §4） |
| `reference/yaml-workbench/` | 形态B 真实源码快照（只读对照） | 同上 |
| `scaffold/new-plugin.mjs` | 一键生成脚本 | 改占位符约定要同步 `README` 与 `docs/04` |
| `capabilities/` | 单能力实现库 | 每个能力一个中文文件夹；必须有 `README.md`、`capability.yaml`、`prompt/`、`schema/`、`src/`、`examples/`、`test/`；能力代码不得 import DSH 包 |

## 2. 占位符约定

模板与脚本共用三个占位符，**不要在新模板里自造别的占位符**：

- `__PLUGIN_ID__` → 插件英文标识（小写、`a-z0-9-`）
- `__DISPLAY_ZH__` → 中文显示名
- `__DISPLAY_EN__` → 英文显示名

新增文件若需被替换，确保扩展名在白名单内（`scaffold/new-plugin.mjs` 的 `TEXT_EXT`）。

## 3. 铁律（与 DSH 插件规范一致）

1. React/ReactDOM 一律由宿主提供，不打包、不重复安装。
2. `dsh.client.inject` 只排序激活，**禁止 `require` 宿主 UI 包**；控件自己写。
3. 所有注册用 `ctx.effect` 托管，插件卸载自动清理。
4. 可见文案走 `ctx.locale`；主题跟随 `ctx.theme`。
5. `client.js` 的 `id` 必须等于 `package.json.name`。

## 4. 同步 reference 快照

当上游真实插件（本机 `2611/dsh插件系列/90_独立开发插件/dsh-global-issue-agent`、`dsh-yaml-workbench`）更新时：

```powershell
robocopy <上游插件> <repo>/reference/<名称> /E /XD node_modules .git dist releases
```

再核对 `docs/02`、`docs/03` 里的行号/结构描述是否仍准确。

## 5. 新增单能力

1. 建 `capabilities/<中文能力名>/`，按 `capabilities/README.md` 的结构补齐。
2. 能力是“可复用实现”，不是插件：不 import DSH 包；模型/文件/会话通过参数注入。
3. `prompt/` 放可直接复制的提示词；`schema/` 放输入输出 JSON Schema；`test/` 用 `node:test`。
4. 在 `capabilities/README.md` 索引加一行；跑 `node "capabilities/<能力名>/test/<file>.test.mjs"`。
5. 首次落地参考 `capabilities/文件召回匹配/`：生成约束 → 精确召回 → AI 补充 → 缺失校验。

## 6. 新增一种 UI 形态

1. 在 `templates/` 下加 `<C>-xxx/` 最小骨架；
2. 在 `scaffold/new-plugin.mjs` 的 `ALIASES` 里加别名（如 `c`）；
3. 在 `docs/` 加对应解剖文档，并在 `docs/01` 速览表加一行；
4. 自测：scaffold 生成 + `node --check` / 构建。

## 7. 自测清单（改完必跑）

```bash
node scaffold/new-plugin.mjs A demo-a --out ./_t/demo-a
node scaffold/new-plugin.mjs B demo-b --out ./_t/demo-b
node --check ./_t/demo-a/index.js && node --check ./_t/demo-a/client.js
# B 需在具备 esbuild/tailwind 的环境里：cd ./_t/demo-b && (pnpm i) && node build.mjs
# 能力库：直接跑测试文件（无进程隔离，沙箱环境也可用）
node "capabilities/文件召回匹配/test/file-recall.test.mjs"
```
