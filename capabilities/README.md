# 能力库 · capabilities

> 这里存放「单个能力」的可复用实现，不是完整插件。
> 每个能力一个中文文件夹；插件按需引用或复制。

## 索引

| 能力 | 作用 | 版本 | 目录 |
|---|---|---|---|
| 文件召回匹配 | 用“预期文件名 + 类型”约束生成，精确召回 + AI 补充召回 + 缺失校验 | 1.0.0 | [文件召回匹配](./文件召回匹配/) |

## 目录约定

```text
capabilities/<中文能力名>/
├─ README.md          能力说明、接入方式、边界
├─ capability.yaml    能力元数据（名称/版本/阶段/输入输出）
├─ prompt/            可直接注入的提示词模板
├─ schema/            输入/输出 JSON Schema
├─ src/               无宿主依赖的实现（ESM）
├─ examples/          样例 spec / 候选产物 / AI 返回
└─ test/              node:test 测试
```

## 新增能力

1. 建 `capabilities/<中文能力名>/`，按上面结构补齐。
2. 代码保持宿主无关：需要模型/文件/会话时，用函数参数注入，不直接 import DSH 包。
3. 在 `test/` 放可独立运行的 `node:test`，至少覆盖正常、拒绝、降级三条路径。
4. 更新本索引；跑 `node "capabilities/<能力名>/test/<file>.test.mjs"`（或 `node --test --test-isolation=none ...`）。