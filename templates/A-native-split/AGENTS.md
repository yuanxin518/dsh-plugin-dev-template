# AGENTS.md · 形态A · 原生分栏工作台模板

> 本目录是「原生分栏工作台」的最小可运行骨架（无业务逻辑）。用 scaffold 生成新插件后再删本说明。

## 目录职责

- `index.js`：Host 端。注册 `/api/__PLUGIN_ID__/v1` 数据接口；可选解析 `ui.schema.yaml`。
- `client.js`：Client 端。单文件、无构建、`React.createElement` 手写；布局读 `ui.schema.yaml`。
- `ui.schema.yaml`：声明式 UI 结构（顶部栏 / 左右分栏 / 步骤条 / 分区 / 输入坞）。
- `yaml.mjs`：极简 YAML 解析器（Host 读 schema 用）。
- `locale/`：中英字典。
- `docs/`：说明与预览图。
