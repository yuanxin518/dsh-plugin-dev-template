# dsh-yaml-workbench · 功能工作台

DSH 侧边栏 YAML 驱动功能工作台插件（初版）。

## 目录结构

- `AGENTS.md`：工作台目录约定
- `features/`：内置 YAML 功能定义（含 Prompt 示例与独立 Skill 包示例）
- `skills/yaml-feature-spec/SKILL.md`：可复制到任意目录使用的 YAML 制作与扩展规范
- `docs/`：文档目录
- `notes/`：过程笔记目录
- `issue/`：待排查与待推进事项目录
- `src/`：Host 端加载器、Schema 校验、会话分发与路由追踪模块
- `client.js`：Client 端侧边栏入口与三段式工作台 UI
