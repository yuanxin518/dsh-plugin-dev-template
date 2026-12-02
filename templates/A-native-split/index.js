// Host 端骨架（形态A · 原生分栏工作台）
// ------------------------------------------------------------------
// 形态 A 的客户端是「无构建」的单文件 client.js，布局靠 ui.schema.yaml 声明。
// Host 端只做两件事：
//   1) 提供数据接口（这里用 ctx.connection.fetch.register 注册 /api/<id>/v1）
//   2)（可选）解析 ui.schema.yaml，把声明式布局随数据一起下发给客户端
//
// 真实业务替换点：把内存台账换成 ctx.storageDomain / ctx.sessionController / ctx.llm，
// 即可接入真实会话与模型（参见 reference/global-issue-agent/index.js）。
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseYaml } from './yaml.mjs';

const PLUGIN_DIR = dirname(fileURLToPath(import.meta.url));
const UI_SCHEMA_PATH = join(PLUGIN_DIR, 'ui.schema.yaml');
const API_ROUTE = '/api/__PLUGIN_ID__/v1';

// 声明本插件依赖的宿主服务；缺任何一个就不会激活（不会抛错）。
export const inject = ['connection'];

export function apply(ctx) {
  // —— 极简内存台账（仅演示；真实插件请换成持久化/会话）——
  const items = new Map();
  let seq = 0;
  const nowIso = () => new Date().toISOString();

  const seed = () => {
    for (const s of [
      { title: '示例任务：梳理需求', status: 'pending', summary: '待人工确认后推进。' },
      { title: '示例任务：生成初稿', status: 'running', summary: '执行中，稍后产出结果。' },
    ]) {
      const id = `item-${++seq}`;
      items.set(id, { id, ...s, createdAt: nowIso() });
    }
  };
  seed();

  const list = () => Array.from(items.values()).sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  // 解析声明式布局；失败时返回 null，客户端会退回内置 FALLBACK_UI_SCHEMA。
  const readUiSchema = () => {
    try {
      return parseYaml(readFileSync(UI_SCHEMA_PATH, 'utf8'));
    } catch {
      return null;
    }
  };

  async function handleHttp(request) {
    try {
      if (request.method === 'GET') {
        return Response.json(
          { items: list(), uiSchema: readUiSchema() },
          { headers: { 'cache-control': 'no-store' } },
        );
      }
      if (request.method !== 'POST') {
        return Response.json({ error: 'Method Not Allowed' }, { status: 405 });
      }
      const body = await request.json().catch(() => null);
      if (!body || typeof body !== 'object') {
        return Response.json({ error: '无效请求体' }, { status: 400 });
      }
      if (body.action === 'submit') {
        const id = `item-${++seq}`;
        const item = {
          id,
          title: (body.title || body.prompt || '(未命名任务)').toString().slice(0, 60),
          status: 'pending',
          summary: body.prompt || '',
          createdAt: nowIso(),
        };
        items.set(id, item);
        return Response.json({ item }, { headers: { 'cache-control': 'no-store' } });
      }
      if (body.action === 'confirm') {
        const item = items.get(body.id);
        if (!item) return Response.json({ error: '未找到任务' }, { status: 404 });
        item.status = 'running';
        return Response.json({ item }, { headers: { 'cache-control': 'no-store' } });
      }
      return Response.json({ error: '未知操作' }, { status: 400 });
    } catch (err) {
      return Response.json({ error: err?.message ?? String(err) }, { status: 500 });
    }
  }

  const unregisterFetch = ctx.connection.fetch.register({
    path: API_ROUTE,
    methods: ['GET', 'POST'],
    requestBody: 'buffered',
    fetch: handleHttp,
  });

  // 所有注册都挂在 ctx.effect 上，插件卸载时自动清理。
  ctx.effect(() => () => unregisterFetch());
}
