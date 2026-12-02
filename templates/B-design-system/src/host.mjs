// Host 端骨架（形态B · 设计系统工作台）
// ---------------------------------------------------------------
// 极简数据接口：GET 返回卡片列表，POST submit 追加一张卡片。
// 真实业务替换点：接入 ctx.storageDomain / ctx.sessionController / ctx.llm。
const ROUTE = '/api/__PLUGIN_ID__/v1';

function json(body, status = 200) {
  return Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
}

export function mountHost(ctx, config = {}) {
  const cards = new Map();
  let seq = 0;
  const nowIso = () => new Date().toISOString();

  for (const c of [
    { name: '示例功能 A', desc: '演示卡片网格与表单浮层。', category: '通用' },
    { name: '示例功能 B', desc: '演示历史 Tab 与浮层。', category: '通用' },
  ]) {
    const id = `card-${++seq}`;
    cards.set(id, { id, ...c, createdAt: nowIso() });
  }
  const list = () => Array.from(cards.values());

  async function handle(request) {
    try {
      if (request.method === 'GET') return json({ cards: list() });
      if (request.method !== 'POST') return json({ error: 'Method Not Allowed' }, 405);
      const body = await request.json().catch(() => null);
      if (!body || typeof body !== 'object') return json({ error: '无效请求体' }, 400);
      if (body.action === 'submit') {
        const id = `card-${++seq}`;
        const card = { id, name: body.name || '未命名', desc: body.note || '', category: '自定义', createdAt: nowIso() };
        cards.set(id, card);
        return json({ card });
      }
      return json({ error: '未知操作' }, 400);
    } catch (err) {
      return json({ error: err?.message ?? String(err) }, 500);
    }
  }

  const unregister = ctx.connection.fetch.register({
    path: ROUTE,
    methods: ['GET', 'POST'],
    requestBody: 'buffered',
    fetch: handle,
  });

  return () => {
    try { unregister(); } catch { /* ignore */ }
  };
}
