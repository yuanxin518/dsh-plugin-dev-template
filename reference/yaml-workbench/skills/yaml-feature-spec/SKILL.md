---
name: yaml-feature-spec
description: YAML 功能工作台制作与扩展规范。用于在任意目录编写符合工作台约束的 .yaml 功能定义文件（输入区、Prompt/Skill 过程区、输出区）并集成到 DSH 侧边栏「功能工作台」。
---

# YAML 功能工作台 · 制作与扩展规范 (v1)

本规范用于制作可被 `@local/dsh-yaml-workbench`（功能工作台）自动识别、校验和执行的功能包。您可以将符合本规范的 `.yaml` 文件放到插件的 `features/` 目录，或在工作台「扩展目录」中添加任意本地文件夹路径后点击刷新即可生效。

---

## 1. 目录组织方式（两种均可）

### 方式 A：单文件模式（适合纯 Prompt 或引用已安装 Skill）
```
my-features/
└── daily-polish.yaml
```

### 方式 B：独立功能包模式（推荐用于挂载单个独立 Skill）
```
my-features/
└── contract-review/
    ├── feature.yaml       # 主描述文件（优先识别）
    └── skill/
        └── SKILL.md       # 独立 Skill 正文（process.skill.path: ./skill）
```

> 扫描规则：最多递归 3 层；遇到 `feature.yaml` / `feature.yml` 时将其视为该目录的入口；忽略 `_` 开头的草稿/模板目录以及 `skill/`、`skills/`、`assets/`、`node_modules/` 等子目录。

---

## 2. YAML v1 字段契约

```yaml
version: 1                        # 固定为 1
id: my-feature-id                 # 必填，唯一标识（字母/数字/连字符/下划线）
name: 功能展示名称                 # 必填，侧边列表与标题显示
category: 文档处理                 # 可选，默认「通用」，用于分类筛选
description: 一句话说明功能用途     # 可选，卡片简介

# 1. 输入内容区（inputs）
inputs:
  - key: content                  # 必填，变量名（字母/数字/下划线），过程区用 {{content}} 引用
    label: 输入内容                # 必填，表单字段标题
    type: textarea                # 支持: text | textarea | number | select | boolean | file | files
    required: true                # 是否必填，默认 false
    placeholder: 请输入内容…       # 可选占位提示
    description: 字段补充说明       # 可选字段说明
    rows: 6                       # type=textarea 时可选行数（1~30）
    default: ""                   # 可选默认值
    options:                      # type=select 时必填
      - 选项A
      - label: 选项B显示名
        value: option_b

# 2. 过程区（process）：默认支持 prompt 与 skill 两种模式
process:
  kind: prompt                    # 必填：prompt | skill
  showSteps: true                 # 可选，是否在过程区展示执行步骤与依据，默认 true

  # 当 kind == prompt 时填写：
  prompt:
    system: |                     # 可选，系统角色/规则约束
      你是一名严谨的项目助理。
    template: |                   # 必填，支持 {{key}} 变量替换
      请处理以下内容：
      {{content}}
    preset: ""                    # 可选，指定 DSH agentPreset ID；留空自动选择可用预设
    allowTools: false             # 可选，默认 false

  # 当 kind == skill 时填写：
  skill:
    mode: local                   # local（独立目录 SKILL.md）| installed（DSH 已安装 Skill 名称）
    path: ./skill                 # mode=local 时必填，相对本 YAML 或绝对路径（指向含 SKILL.md 的目录）
    name: ""                      # mode=installed 时必填，例如 weekly-report-filler
    instruction: |                # 必填，传给 Skill 的任务模板，支持 {{key}}
      请基于输入执行分析：
      {{content}}
    workspace: ""                 # 可选，指定目标工作区 ID 或路径；留空则由工作台按输入自动匹配或待人确认
    preset: ""                    # 可选，指定 DSH agentPreset ID

# 3. 输出内容区（output）
output:
  format: markdown                # 可选：markdown | text | json | yaml，默认 markdown
  schemaHints: |                  # 可选，追加到指令末尾的输出结构要求
    请分点输出结论与依据。
  saveDeliverables: true          # 可选，是否收集并展示生成的文件产物，默认 true
```

---

## 3. 工作区自动分发与“待人推进”机制

- 当界面或 YAML 指定了明确工作区时，过程区会记录「选择依据」并立即创建隔离会话执行。
- 当处于「自动分发」模式时，工作台会基于输入文本与功能元信息匹配已注册工作区的名称/路径关键词：
  - **唯一命中**：自动分发并记录命中关键词作为依据；
  - **未命中或命中多个**：状态置为 `待人确认推进 (pending_human)`，展示候选工作区与原因，等待用户点击确认后才真正创建对话并执行。
