# 形态A · 原生分栏工作台模板

无构建、依赖最少的「左右分栏工作台」骨架。左栏为任务队列，右栏为详情（步骤条 + 可折叠分区）与底部输入坞。

- 入口：`window.__ModuleLoader__.load({ id, factory })`，工厂 `require('react')`，返回 `{ inject, apply }`。
- 布局：`ui.schema.yaml` 声明 `split-workbench`，Host 解析后随数据下发，客户端合并渲染。
- 样式：全部内联 `<style>`，颜色用 `currentColor`/透明度，自动跟随宿主明暗主题。
- 无 JSX、无 Tailwind、无第三方组件库，改起来最轻。

详见 `docs/DETAIL.md` 与仓库根 `docs/02-形态A-原生分栏工作台.md`。
