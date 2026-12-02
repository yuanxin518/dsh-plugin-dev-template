// Host 端入口（形态B · 设计系统工作台）
// 形态B 的客户端由 src/*.jsx 经 build.mjs 构建成 client.js；Host 端只要提供数据接口即可。
import { mountHost } from './src/host.mjs';

export function apply(ctx, config) {
  // 只依赖 connection（HTTP 路由）；缺则插件不激活。按需增减依赖。
  ctx.inject(['connection'], (innerCtx) => {
    const unmount = mountHost(innerCtx, config);
    innerCtx.effect(() => unmount);
  });
}
