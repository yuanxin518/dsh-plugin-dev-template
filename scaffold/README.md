# scaffold · 一键生成新插件

```bash
node scaffold/new-plugin.mjs <A|B> <plugin-id> [--zh 中文名] [--en EnglishName] [--out 输出目录] [--force]
```

- `A` = 形态A 原生分栏工作台（无构建）
- `B` = 形态B 设计系统工作台（需 `pnpm install && node build.mjs` 构建）
- 占位符替换：`__PLUGIN_ID__`→插件标识、`__DISPLAY_ZH__`→中文名、`__DISPLAY_EN__`→英文名
- 默认输出到 `./plugins/<plugin-id>`；`--force` 允许写入已存在目录

生成后照 `docs/04-快速生成新插件.md` 接业务。
