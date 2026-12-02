# 文件召回匹配

> 把“模型该生成什么文件、产物怎么找回”做成一个可复用能力：生成前用**预期文件名 + 类型**约束模型，召回时先做**名称 + 类型全匹配**，再用 **AI 补充匹配**兜底，最后做**缺失校验与补齐话术**。
>
> 来源：`2611/dsh插件系列/90_独立开发插件/dsh-global-issue-agent` 的 artifactSpec 生成约束与产物召回逻辑；这里抽成宿主无关实现，并补上 AI 补充召回与规则兜底。

不是完整插件，不依赖 DSH 运行时；模型调用、文件是否存在、`present` 工具都由宿主注入。

## 1. 解决什么问题

任务型插件常见三件事：

1. 提示词只说“生成一份报告”，模型自由命名，最后找不到文件。
2. 产物召回只能靠路径扫描，同目录一多就混入无关文件。
3. 模型确实生成了，但文件名和预期不完全一致，直接判失败太硬。

这个能力把三件事拆开：

- **生成约束**：提前把预期文件名、类型、扩展名、内容要求写进提示词，并要求用 `present` 声明。
- **精确召回**：文件名（basename）与类型同时匹配，才算命中。
- **AI 补充召回**：精确没命中的，交给模型按“文件名至少包含 xxx、类型必须是 xxx”判断；模型结果还要过规则校验，防止瞎认。
- **校验补齐**：缺什么列什么，生成一段可直接发回会话的补齐提示。

## 2. 流程

```text
任务输入
  │
  ├─ normalizeArtifactSpec()      预期产物规格归一化
  │
  ├─ buildGenerationPrompt()      生成前：把文件名/类型/清单写进任务提示词
  │
  ▼
模型生成文件 + present 声明
  │
  ├─ recallExact()                精确召回：名称 + 类型全匹配
  │
  ├─ recallArtifactsWithAi()      补充召回：仅对未命中的预期调用 AI
  │
  ├─ recallByType()               无名预期：按类型兜底
  │
  ├─ mergeMatches()               精确 > AI > 类型，去重
  │
  ├─ validateArtifacts()          最终校验：缺哪些
  │
  └─ buildRepairPrompt()          缺失时生成补齐话术
```

## 3. 目录

```text
文件召回匹配/
├─ README.md
├─ capability.yaml
├─ prompt/
│  ├─ 生成约束.md          生成前的提示词模板
│  └─ AI匹配.md            AI 补充召回的提示词模板
├─ schema/
│  └─ artifact-spec.schema.json
├─ src/
│  ├─ index.mjs
│  ├─ spec.mjs             类型/扩展名/规格归一化
│  ├─ prompt.mjs           生成与补齐提示词
│  ├─ recall.mjs           精确召回、类型兜底、合并与选择
│  ├─ ai-match.mjs         AI 补充召回 + 规则校验
│  └─ validate.mjs         最终校验
├─ examples/
│  ├─ artifact-spec.json
│  ├─ deliverables.json
│  └─ ai-match-response.json
└─ test/
   └─ file-recall.test.mjs
```

## 4. 快速接入

```js
import {
  normalizeArtifactSpec,
  buildGenerationPrompt,
  recallArtifacts,
  validateArtifacts,
  buildRepairPrompt,
} from './capabilities/文件召回匹配/src/index.mjs';

// 1) 归一化预期产物规格（用户设置优先，其次按任务文本推断）
//    如果任务来自“选项 + 补充内容”的提问，把 { questions, answers } 一并传入
const spec = normalizeArtifactSpec(userSpec, {
  prompt: taskText,
  source: 'human',
  clarifications: { questions, answers }, // answers: [{ id, selected, custom }]
});

// 2) 生成前：把约束拼进任务提示词
const dispatchPrompt = [
  buildGenerationPrompt(spec),
  '',
  taskText,
].join('\n');

// 3) 产物事件收集后：精确召回 + AI 补充召回
const result = await recallArtifacts({
  deliverables,
  spec,
  ai: {
    enabled: true,
    callModel,          // 宿主注入，见 §8
    minConfidence: 0.6,
  },
});

// 4) 最终校验；不通过就生成补齐话术
const check = validateArtifacts(spec, result.selected);
if (!check.passed) {
  const repairPrompt = buildRepairPrompt(spec, check.missing);
  // 把 repairPrompt 发回原会话，要求补齐后再 present
}
```

`deliverables` 的每一项至少要有：

```json
{ "path": "C:\\work\\本周周报.docx", "fileType": "word", "source": "presented" }
```

`fileType` 缺省时，能力会按扩展名推断。

## 5. 预期产物规格

```json
{
  "type": "word",
  "extensions": [".docx"],
  "description": "Word 周报，至少包含本周进展、风险、下周计划",
  "items": [
    {
      "name": "本周周报.docx",
      "type": "word",
      "extensions": [".docx"],
      "description": "本周进展、风险、下周计划"
    },
    {
      "name": "风险清单.xlsx",
      "type": "excel",
      "extensions": [".xlsx"],
      "description": "风险项、影响、责任人、截止时间"
    }
  ]
}
```

字段：

| 字段 | 说明 |
|---|---|
| `type` | `word` / `excel` / `ppt` / `pdf` / `markdown` / `html` / `code` / `image` / `text` / `other` |
| `extensions` | 允许扩展名；缺省按类型取默认值 |
| `description` | 内容要求，会进入生成提示词 |
| `items[].name` | 预期文件名，建议含扩展名；只有带 `name` 的项参与精确匹配和 AI 匹配 |
| `items[].required` | 默认 `true`；`false` 表示缺失不阻断完成 |

归一化规则：

- 类型接受中文/英文写法，例如 `Word 报告` → `word`、`表格` → `excel`。
- 扩展名统一小写并补前导点；缺省时按类型补默认扩展名。
- `name` 只取 basename，去掉目录；没有扩展名且类型只有一个默认扩展名时自动补上。

## 6. 召回规则

### 6.1 精确召回（名称 + 类型）

必须同时满足：

1. 候选文件 basename 与预期 `name` 完全一致（大小写不敏感，路径分隔符不参与）。
2. 候选类型与预期 `type` 一致；或候选扩展名在预期 `extensions` 内。

同名但类型不对（例如预期 `.docx`，实际给了 `.pdf`）不算精确命中。

### 6.2 AI 补充召回

只对**未命中的带名预期**和**未被精确占用的候选**调用。提示词核心：

> 候选文件名至少要包含预期文件名的主干（去掉扩展名），并且类型必须是预期类型、扩展名在允许范围内；仅内容主题相似不算匹配；不确定就不匹配。

AI 返回后还要过规则校验：

- `candidateId` 必须来自候选列表，不能编造。
- `expectedIndex` 必须存在且该预期带 `name`。
- 候选 basename 必须包含预期主干。
- 类型必须匹配。
- `confidence >= minConfidence`（默认 0.6）。

任何一条不满足就丢弃，并记录拒绝原因。**AI 只做补充，不能覆盖精确结果。**

### 6.3 类型兜底

没有 `name` 的预期项，按类型匹配；同一类型只有一个无名预期时才兜底，避免把同类型的多个文件混在一起。

### 6.4 合并顺序

```text
精确（exact） > AI（ai） > 类型（type）
```

同一预期只保留优先级最高的一条；同一路径只出现一次。

## 7. AI 输出契约

```json
{
  "matches": [
    {
      "candidateId": "d0",
      "expectedIndex": 0,
      "confidence": 0.92,
      "reason": "文件名包含“本周周报”，类型为 docx"
    }
  ]
}
```

只允许返回候选列表里的 `candidateId`；没有匹配就返回 `{ "matches": [] }`。解析失败、模型超时、返回非 JSON 都按“AI 补充失败”降级，不影响精确结果。

## 8. 宿主适配

能力本身不 import DSH 包。需要模型时传：

```js
const callModel = async ({ system, user, signal }) => {
  // 用宿主模型跑一次，返回纯文本
  // DSH 里可用 ctx.llm.prepareCall / ctx.agents，具体按当前版本接口写
};
```

需要判断文件是否真实存在、是否用 `present` 声明，也由宿主负责；本能力只处理“候选列表 → 匹配结果”。

## 9. 边界

- **不替代内容校验**：只看文件名和类型，不判断内容质量。
- **不做文件系统扫描**：`deliverables` 由宿主从 `present`、工具结果或路径引用中收集。
- **不保证 AI 一定召回**：AI 是补充层，精确匹配才是主路径。
- **`present` 是 DSH 约定**：生成提示词里会要求调用；其他宿主可把这段替换成自己的声明方式。
- **同名多文件**：精确匹配取第一个未占用候选；需要多版本时应在 `items` 里写不同文件名。

## 10. 对话是“选项 + 补充内容”的样式

DSH / yaml-workbench 的提问通常是：先给几个选项，用户选完，再在同一个提问里补充内容。能力直接吃这个结构：

```js
const clarifications = {
  questions: run.interaction.questions, // [{ id, question, header, options, multiSelect }]
  answers,                              // [{ id, selected: ['Word'], custom: '再加一份风险清单.xlsx' }]
};

const spec = normalizeArtifactSpec(userSpec, {
  prompt: taskText,
  clarifications,
});

// 用户答复后，把更新后的产物要求发回会话
const followUp = buildClarificationMessage(spec, clarifications);
```

规则：

1. **产物/格式/类型类问题**的选项会更新 `spec.type` 和默认扩展名；其它问题的选择会写入 `description` 的补充要求。
2. **补充内容**会写进 `description`；其中明确写出的文件名（如 `风险清单.xlsx`、反引号内文件名、`文件名：...`）会加入 `items`，参与精确召回。
3. **AI 匹配**会带上已确认的选择与补充内容，并在 system prompt 里明确：这是内部匹配调用，不要向用户提问，信息不足就返回空匹配。
4. **每次收到新答复都要重新归一化并重发 `buildClarificationMessage`**，不要只在首轮拼一次提示词；否则模型会按旧的文件清单生成。

兼容的输入形态：

```js
// DSH / yaml-workbench
{ questions: [...], answers: [{ id, selected: [...], custom: '...' }] }

// 或者直接给澄清项
[{ question: '选择产物格式', options: ['Word', 'Excel'], selected: ['Word'], supplement: '...' }]
```

## 11. 验证

```bash
# 直接跑测试文件（无进程隔离，沙箱环境也可用）
node "capabilities/文件召回匹配/test/file-recall.test.mjs"

# 或用 Node 测试运行器（不启用进程隔离）
node --test --test-isolation=none "capabilities/文件召回匹配/test/file-recall.test.mjs"
```

测试覆盖：规格归一化、精确名称+类型、同名异型拒绝、大小写/路径分隔符、AI 补充、AI 瞎认拒绝、AI 失败降级、缺失校验与补齐话术。