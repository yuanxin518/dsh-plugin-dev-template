# 形态B · 设计系统工作台模板

JSX + Tailwind + Radix/shadcn 的「设计系统工作台」骨架：顶部栏 + Tab（卡片/历史）+ 卡片网格 + Dialog 浮层。

## 构建

```bash
pnpm install        # 首次
node build.mjs      # 生成 src/tw.css 并打包 client.js
```

> 必须先构建再安装：`package.json` 的 `./client` 指向构建产物 `client.js`。

## 结构

- `src/entry.jsx` → 注册 locale + 插槽（`main` / `sidebar.panellist`）。
- `src/client.jsx` → `ThemedWorkbench`（跟随宿主明暗）+ `Page`（布局）。
- `src/ui.jsx` → 可复用组件库（shadcn 风格，基于 Radix）；换风格只改这里。
- `src/styles.css` → `.yw-root` 的 HSL 主题变量（light / dark）。

详见 `docs/DETAIL.md` 与仓库根 `docs/03-形态B-设计系统工作台.md`。
