// Client 端骨架（形态B · 设计系统工作台）
// ==================================================================
// 特点：JSX + Tailwind + Radix/shadcn(fx) + lucide 图标，由 build.mjs 构建成 client.js。
// React/ReactDOM 由宿主提供（build 里 external），组件库随包构建。
import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { ArrowRight, History, LayoutGrid, RefreshCw, Search, Sparkles } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  Spinner,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
  cn,
} from './ui.jsx';
import twCss from './tw.css';

const API = '/api/__PLUGIN_ID__/v1';

export const locales = {
  zh: {
    title: '__DISPLAY_ZH__',
    subtitle: '设计系统工作台骨架 · 卡片网格 / 历史列表 / 浮层',
    tabCards: '功能卡片',
    tabHistory: '任务历史',
    searchPlaceholder: '搜索名称、描述或分类…',
    reload: '刷新',
    empty: '暂无功能卡片',
    historyEmpty: '暂无任务历史',
    cardCta: '填写表单',
    newTask: '发起任务',
    nameLabel: '名称',
    noteLabel: '说明',
    submit: '提交',
    cancel: '取消',
    submitted: '已提交',
    loading: '加载中…',
  },
  en: {
    title: '__DISPLAY_EN__',
    subtitle: 'Design-system workbench skeleton · cards / history / overlays',
    tabCards: 'Cards',
    tabHistory: 'History',
    searchPlaceholder: 'Search name, description or category…',
    reload: 'Refresh',
    empty: 'No cards yet',
    historyEmpty: 'No history yet',
    cardCta: 'Open form',
    newTask: 'New task',
    nameLabel: 'Name',
    noteLabel: 'Note',
    submit: 'Submit',
    cancel: 'Cancel',
    submitted: 'Submitted',
    loading: 'Loading…',
  },
};

async function api(method, body) {
  const res = await fetch(API, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

function Page({ ctx, t, portalContainer }) {
  const [cards, setCards] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [activeTab, setActiveTab] = useState('cards');
  const [toast, setToast] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  async function load() {
    setLoading(true);
    setToast('');
    try {
      const data = await api('GET');
      setCards(Array.isArray(data.cards) ? data.cards : []);
    } catch (err) {
      setToast(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void load(); }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return cards.filter((c) => !q || [c.name, c.desc, c.category].filter(Boolean).join(' ').toLowerCase().includes(q));
  }, [cards, search]);

  async function handleSubmit(e) {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    try {
      const data = await api('POST', { action: 'submit', name, note });
      setCards((prev) => [...prev, data.card]);
      setName('');
      setNote('');
      setFormOpen(false);
      setToast(t('submitted'));
      setActiveTab('cards');
    } catch (err) {
      setToast(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Tabs value={activeTab} onValueChange={setActiveTab} className="flex h-full min-h-0 flex-col overflow-hidden bg-background text-foreground">
      {/* Header */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b px-7 py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border bg-muted">
            <Sparkles className="h-5 w-5 text-primary" />
          </div>
          <div>
            <h1 className="text-base font-semibold leading-tight tracking-tight">{t('title')}</h1>
            <p className="text-xs text-muted-foreground">{t('subtitle')}</p>
          </div>
        </div>

        <TabsList>
          <TabsTrigger value="cards">
            <LayoutGrid className="h-3.5 w-3.5" />
            {t('tabCards')}
            <Badge variant="secondary" className="ml-0.5 px-1.5 py-0 text-[11px]">{cards.length}</Badge>
          </TabsTrigger>
          <TabsTrigger value="history">
            <History className="h-3.5 w-3.5" />
            {t('tabHistory')}
          </TabsTrigger>
        </TabsList>

        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="search"
              placeholder={t('searchPlaceholder')}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-56 pl-8"
            />
          </div>
          <Button variant="outline" size="icon" disabled={loading} onClick={() => void load()} title={t('reload')} aria-label={t('reload')}>
            <RefreshCw className={cn('h-4 w-4', loading && 'animate-spin')} />
          </Button>
          <Button size="sm" onClick={() => setFormOpen(true)}>{t('newTask')}</Button>
        </div>
      </header>

      {toast && (
        <div role="status" className="mx-7 mt-3 rounded-lg border bg-muted px-4 py-2 text-xs font-medium">{toast}</div>
      )}

      {/* Main content */}
      <main className="min-h-0 flex-1 overflow-auto px-7 py-6">
        <TabsContent value="cards" className="mt-0">
          {loading ? (
            <div className="grid place-items-center py-24"><Spinner className="h-6 w-6 text-muted-foreground" /></div>
          ) : filtered.length === 0 ? (
            <div className="grid place-items-center py-24 text-muted-foreground"><p className="text-sm">{t('empty')}</p></div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
              {filtered.map((c) => (
                <Card
                  key={c.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => { setName(c.name); setNote(c.desc || ''); setFormOpen(true); }}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setFormOpen(true); } }}
                  className="group flex cursor-pointer flex-col justify-between transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <CardHeader className="pb-2">
                    <div className="flex items-start justify-between gap-2">
                      <CardTitle className="text-sm leading-snug">{c.name}</CardTitle>
                      <Badge variant="outline">{c.category || '通用'}</Badge>
                    </div>
                  </CardHeader>
                  <CardContent className="pb-3">
                    <CardDescription className="line-clamp-2 min-h-[2.5rem] text-xs leading-relaxed">{c.desc || '\u00A0'}</CardDescription>
                  </CardContent>
                  <CardFooter className="pt-0 text-xs font-medium text-muted-foreground transition-colors group-hover:text-primary">
                    <span>{t('cardCta')}</span>
                    <ArrowRight className="ml-1 h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                  </CardFooter>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="history" className="mt-0">
          <div className="mx-auto grid max-w-4xl gap-3">
            {cards.length === 0 ? (
              <div className="grid place-items-center py-24 text-muted-foreground"><p className="text-sm">{t('historyEmpty')}</p></div>
            ) : (
              cards.map((c) => (
                <div key={c.id} className="rounded-lg border bg-card p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium">{c.name}</span>
                    <span className="text-[11px] text-muted-foreground">{c.createdAt}</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </TabsContent>
      </main>

      {/* Form dialog */}
      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent container={portalContainer}>
          <DialogHeader>
            <DialogTitle>{t('newTask')}</DialogTitle>
            <DialogDescription>{t('subtitle')}</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="grid gap-3">
            <div className="grid gap-1.5">
              <Label>{t('nameLabel')}</Label>
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={t('nameLabel')} />
            </div>
            <div className="grid gap-1.5">
              <Label>{t('noteLabel')}</Label>
              <Textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('noteLabel')} />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setFormOpen(false)}>{t('cancel')}</Button>
              <Button type="submit" disabled={busy}>{t('submit')}</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </Tabs>
  );
}

function ThemedWorkbench({ ctx, t }) {
  const rootRef = useRef(null);
  const [container, setContainer] = useState(null);

  useSyncExternalStore((f) => ctx.locale.subscribe(f), () => ctx.locale.getSnapshot(), () => ctx.locale.getSnapshot());
  const themeSnap = useSyncExternalStore((f) => ctx.on('theme/change', f), () => ctx.theme.getTheme(), () => ctx.theme.getTheme());
  const dark = themeSnap?.active?.colorScheme === 'dark';

  useEffect(() => { setContainer(rootRef.current); }, []);

  return (
    <div ref={rootRef} className={cn('yw-root', dark && 'dark')}>
      <style>{twCss}</style>
      <Page ctx={ctx} t={t} portalContainer={container} />
    </div>
  );
}

export default ThemedWorkbench;
