import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  Archive,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Cpu,
  FileText,
  FolderOpen,
  History,
  Hourglass,
  LayoutGrid,
  Loader2,
  MessageSquare,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  Sparkles,
  Trash2,
  Upload,
  XCircle,
} from 'lucide-react';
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
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  Select,
  Separator,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  Spinner,
  Switch,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
  cn,
} from './ui.jsx';
import twCss from './tw.css';

const API = '/api/yaml-workbench/v1';

export const locales = {
  zh: {
    title: '功能工作台',
    subtitle: 'YAML 约束驱动 · 表单提交后绑定对话并可在任务历史中随时跳转',
    tabCards: '功能卡片',
    tabHistory: '任务历史',
    searchCards: '搜索功能名称、描述或分类…',
    searchRuns: '搜索任务名称、工作区或输出…',
    reload: '刷新 YAML',
    spec: 'YAML 规范',
    workspaceLabel: '目标工作区',
    workspaceFixed: '默认写入「功能工作台」工作区；创建失败时兜底到 DSH 未分组默认目录。',
    emptyFeatures: '暂无可用功能，请在 features/ 目录添加 .yaml 文件',
    emptyRuns: '暂无任务历史，点击任意功能卡片并填写表单即可发起任务',
    noMatch: '没有符合条件的内容',
    diagTitle: 'YAML 校验诊断',
    pickFiles: '选择文件',
    submitRun: '提交并进入任务历史',
    submitting: '正在提交…',
    cancel: '取消',
    cancelRun: '取消任务',
    confirmContinue: '确认工作区并继续',
    creatingSession: '正在创建绑定对话…',
    jumpToChat: '跳转到对话',
    boundSession: '已绑定对话',
    basisLabel: '分发依据',
    stepsToggle: '过程步骤与依据',
    outputLabel: '输出结果',
    deliverables: '产物文件',
    copyOutput: '复制结果',
    copied: '已复制',
    save: '保存并重载',
    builtIn: '内置目录',
    notFound: '（目录不存在）',
    cardCta: '填写表单',
    status_done: '完成',
    status_running: '执行中',
    status_completed: '已完成',
    status_pending_human: '待人推进',
    pendingHint: '任务在对话里等待你的回答或授权，点击「跳转到对话」处理后会自动继续。',
    pendingApprovalHint: '智能体在对话里请求授权，点击「跳转到对话」批准或拒绝后会自动继续。',
    sessionLost: '绑定对话已不存在',
    sessionLostHint: 'DSH 重启或会话被清理后原对话无法再打开。可以「取消任务」结束它，或用「重新发起」基于相同输入开一个新对话。',
    restartRun: '重新发起',
    stageAll: '全部',
    stageRunning: '执行中',
    stagePending: '待推进',
    stageReview: '待验收',
    stageDone: '已完成',
    stageEmpty: '该状态下暂无任务',
    acceptRun: '验收通过',
    accepted: '已验收',
    archive: '归档',
    archiveList: '归档列表',
    archiveHint: '归档的任务不再出现在任务列表中，可恢复或删除其对话。',
    archiveEmpty: '归档列表为空',
    archivedToast: '已归档',
    modelLabel: '默认模型',
    modelUnavailable: '未配置模型',
    modelSwitched: '默认模型已切换',
    attachmentsLabel: '附件（图片 / 文件）',
    addAttachment: '添加附件',
    attachHint: '点击添加，或把图片/文件拖到这里、直接粘贴截图；图片会随任务一起发送给模型。',
    removeAttachment: '移除',
    uploadFailed: '上传失败',
    preparing: '正在创建对话…',
    uploadingFiles: '正在上传附件…',
    dispatching: '正在提交任务…',
    approvalNeeded: '需要你确认操作',
    approve: '批准',
    reject: '拒绝',
    answerPlaceholder: '输入你的回答（或选择上方选项）',
    submitAnswer: '提交答复',
    restore: '恢复',
    restoredToast: '已恢复到任务列表',
    deleteConversation: '删除对话',
    deletedToast: '已删除',
    deleteConfirmTitle: '删除后无法恢复',
    deleteConfirmBody: '将同时删除该任务记录与绑定的对话，此操作不可撤销，确认删除？',
    deleteForever: '确认删除',
    status_failed: '失败',
    status_cancelled: '已取消',
    specTitle: 'YAML 功能制作规范',
    specDesc: '查看或复制以下规范到任何目录以创建新的 YAML 功能包。',
    requiredMsg: '请填写必填项：',
    submittedToast: '任务已创建并进入任务历史',
  },
  en: {
    title: 'Feature workbench',
    subtitle: 'YAML-driven · submit the form to create a conversation-bound task in history',
    tabCards: 'Features',
    tabHistory: 'Task history',
    searchCards: 'Search features…',
    searchRuns: 'Search task history…',
    reload: 'Reload YAML',
    spec: 'YAML spec',
    workspaceLabel: 'Target workspace',
    workspaceFixed: 'Runs land in the "Feature workbench" workspace; falls back to the DSH ungrouped default folder.',
    emptyFeatures: 'No features found. Add .yaml files under features/.',
    emptyRuns: 'No tasks yet. Click a feature card and submit the form to start one.',
    noMatch: 'Nothing matches your search',
    diagTitle: 'YAML diagnostics',
    filePlaceholder: 'Enter file path(s), one per line, or pick files',
    pickFiles: 'Pick files',
    submitRun: 'Submit to task history',
    submitting: 'Submitting…',
    cancel: 'Cancel',
    cancelRun: 'Cancel task',
    confirmContinue: 'Confirm workspace & continue',
    creatingSession: 'Creating bound conversation…',
    jumpToChat: 'Jump to conversation',
    boundSession: 'Bound session',
    basisLabel: 'Basis',
    stepsToggle: 'Process steps & basis',
    outputLabel: 'Output',
    deliverables: 'Deliverables',
    copyOutput: 'Copy',
    copied: 'Copied',
    save: 'Save & reload',
    builtIn: 'Built-in',
    notFound: '(missing)',
    cardCta: 'Open form',
    status_done: 'Done',
    status_running: 'Running',
    status_completed: 'Completed',
    status_pending_human: 'Pending human',
    pendingHint: 'The task is waiting for your answer or approval in the conversation. Open it and it resumes automatically.',
    pendingApprovalHint: 'The agent is asking for approval in the conversation. Open it and approve or reject to continue.',
    sessionLost: 'Bound conversation no longer exists',
    sessionLostHint: 'After a DSH restart or session cleanup the original conversation cannot be reopened. Cancel the task, or start a new run with the same inputs.',
    restartRun: 'Run again',
    stageAll: 'All',
    stageRunning: 'Running',
    stagePending: 'Pending input',
    stageReview: 'To review',
    stageDone: 'Done',
    stageEmpty: 'No tasks in this state',
    acceptRun: 'Accept',
    accepted: 'Accepted',
    archive: 'Archive',
    archiveList: 'Archive',
    archiveHint: 'Archived tasks leave the task list. Restore them, or delete their conversation.',
    archiveEmpty: 'The archive is empty',
    archivedToast: 'Archived',
    modelLabel: 'Default model',
    modelUnavailable: 'No model configured',
    modelSwitched: 'Default model switched',
    attachmentsLabel: 'Attachments (images / files)',
    addAttachment: 'Add attachment',
    attachHint: 'Click to add, drag files here, or paste a screenshot. Images are sent to the model with the task.',
    removeAttachment: 'Remove',
    uploadFailed: 'Upload failed',
    preparing: 'Creating conversation…',
    uploadingFiles: 'Uploading attachments…',
    dispatching: 'Submitting task…',
    approvalNeeded: 'Approval required for',
    approve: 'Approve',
    reject: 'Reject',
    answerPlaceholder: 'Type your answer, or pick an option above',
    submitAnswer: 'Submit answer',
    restore: 'Restore',
    restoredToast: 'Restored to the task list',
    deleteConversation: 'Delete conversation',
    deletedToast: 'Deleted',
    deleteConfirmTitle: 'This cannot be undone',
    deleteConfirmBody: 'The task record and its bound conversation are deleted permanently. Delete anyway?',
    deleteForever: 'Delete permanently',
    status_failed: 'Failed',
    status_cancelled: 'Cancelled',
    specTitle: 'YAML feature specification',
    specDesc: 'Use this specification anywhere to create new YAML feature definitions.',
    requiredMsg: 'Required field missing: ',
    submittedToast: 'Task created in task history',
  },
};

const engineMeta = {
  prompt: { badge: 'blue', label: 'Prompt' },
  skill: { badge: 'violet', label: 'Skill' },
};

const statusMeta = {
  running: { badge: 'blue', icon: <Loader2 className="h-3 w-3 animate-spin" /> },
  completed: { badge: 'green', icon: <CheckCircle2 className="h-3 w-3" /> },
  done: { badge: 'green', icon: <CheckCircle2 className="h-3 w-3" /> },
  pending_human: { badge: 'amber', icon: <Hourglass className="h-3 w-3" /> },
  failed: { badge: 'red', icon: <XCircle className="h-3 w-3" /> },
  cancelled: { badge: 'zinc', icon: null },
};

async function apiFetch(query, body) {
  const res = await fetch(`${API}${query}`, {
    cache: 'no-store',
    ...(body !== undefined && {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

function FeatureFormDialog({ feature, open, onOpenChange, onCreated, portalContainer, t, ctx }) {
  const [values, setValues] = useState({});
  const [attachments, setAttachments] = useState([]);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [phase, setPhase] = useState('');
  const [dragging, setDragging] = useState(false);
  const fileRefs = useRef({});
  const attachmentPicker = useRef(null);
  const composingRef = useRef(false);

  const supportedImages = useMemo(() => new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']), []);

  function addFiles(list) {
    const incoming = Array.from(list || []).filter(f => f && f.size <= 20 * 1024 * 1024);
    if (!incoming.length) return;
    setAttachments(prev => [
      ...prev,
      ...incoming.map(file => ({
        key: `${file.name}-${file.size}-${file.lastModified}-${Math.random().toString(36).slice(2, 7)}`,
        file,
        isImage: supportedImages.has(file.type),
        url: supportedImages.has(file.type) ? URL.createObjectURL(file) : null,
      })),
    ]);
  }

  function removeAttachment(key) {
    setAttachments(prev => {
      const hit = prev.find(a => a.key === key);
      if (hit?.url) URL.revokeObjectURL(hit.url);
      return prev.filter(a => a.key !== key);
    });
  }

  useEffect(() => () => {
    setAttachments(prev => {
      for (const a of prev) if (a.url) URL.revokeObjectURL(a.url);
      return [];
    });
  }, []);

  useEffect(() => {
    if (!feature || !open) return;
    const defaults = {};
    for (const field of feature.inputs || []) {
      const def = field.default;
      if (field.type === 'files' && Array.isArray(def)) {
        defaults[field.key] = def.join('\n');
      } else {
        defaults[field.key] = def ?? (field.type === 'boolean' ? false : '');
      }
    }
    setValues(defaults);
    setAttachments([]);
    setError('');
  }, [feature?.id, open]);

  async function handleSubmit(e) {
    e.preventDefault();
    if (!feature || submitting) return;
    setError('');

    const payloadInputs = {};
    for (const field of feature.inputs || []) {
      const raw = values[field.key];
      const normalized =
        field.type === 'files'
          ? String(raw || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean)
          : raw;
      if (field.required) {
        const empty =
          normalized === undefined ||
          normalized === null ||
          (typeof normalized === 'string' && !normalized.trim()) ||
          (Array.isArray(normalized) && normalized.length === 0);
        if (empty) {
          setError(`${t('requiredMsg')}${field.label}`);
          return;
        }
      }
      payloadInputs[field.key] = normalized;
    }

    setSubmitting(true);
    try {
      // Phase 1: create the bound conversation first, so staged uploads belong to it.
      setPhase(t('preparing'));
      const prep = await apiFetch('', {
        action: 'prepare_run',
        featureId: feature.id,
        inputs: payloadInputs,
      });
      const sessionId = prep.sessionId;
      if (!sessionId) throw new Error(t('modelUnavailable'));

      // Phase 2: upload through the same client upload service the DSH composer uses.
      const receipts = [];
      if (attachments.length && ctx.fileUpload) {
        setPhase(t('uploadingFiles'));
        for (const item of attachments) {
          const { file, isImage } = item;
          const result = isImage
            ? await ctx.fileUpload.uploadImage(sessionId, file, file.type, file.name)
            : await ctx.fileUpload.upload(sessionId, file, file.name);
          if (!result?.ok) {
            throw new Error(`${file.name} — ${result?.error?.message ?? t('uploadFailed')}`);
          }
          receipts.push({ receiptId: result.value.receiptId, name: file.name, kind: isImage ? 'image' : 'file' });
        }
      }

      // Phase 3: prompt the conversation with text + staged attachments.
      setPhase(t('dispatching'));
      const { run } = await apiFetch('', {
        action: 'execute_run',
        runId: prep.run.id,
        attachments: receipts,
      });
      onCreated(run);
      onOpenChange(false);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
      setPhase('');
    }
  }

  const meta = feature ? (engineMeta[feature.process.kind] || engineMeta.prompt) : engineMeta.prompt;

  return (
    <Dialog open={open} onOpenChange={nextOpen => { if (!submitting) onOpenChange(nextOpen); }}>
      <DialogContent container={portalContainer}>
        {feature && (
          <form onSubmit={handleSubmit} className="grid gap-4">
            <DialogHeader>
              <div className="flex flex-wrap items-center gap-2 pr-6">
                <DialogTitle>{feature.name}</DialogTitle>
                <Badge variant={meta.badge}>{meta.label}</Badge>
                <Badge variant="outline">{feature.category}</Badge>
              </div>
              <DialogDescription className={feature.description ? undefined : 'sr-only'}>
                {feature.description || feature.name}
              </DialogDescription>
            </DialogHeader>

            <Separator />

            <div className="grid gap-4">
              {(feature.inputs || []).map(field => {
                const val = values[field.key] ?? '';
                const id = `yw-dlg-${field.key}`;
                return (
                  <div key={field.key} className="grid gap-1.5">
                    {field.type !== 'boolean' && (
                      <Label htmlFor={id}>
                        {field.label}
                        {field.required && <span className="ml-1 text-red-500">*</span>}
                      </Label>
                    )}

                    {field.type === 'textarea' ? (
                      <Textarea
                        id={id}
                        rows={field.rows || 4}
                        placeholder={field.placeholder}
                        value={val}
                        onChange={e => setValues(prev => ({ ...prev, [field.key]: e.target.value }))}
                      />
                    ) : field.type === 'file' || field.type === 'files' ? (
                      <div className="flex items-start gap-2">
                        <Textarea
                          id={id}
                          rows={field.type === 'files' ? 2 : 1}
                          placeholder={field.placeholder || t('filePlaceholder')}
                          value={Array.isArray(val) ? val.join('\n') : String(val)}
                          onChange={e => setValues(prev => ({ ...prev, [field.key]: e.target.value }))}
                        />
                        <input
                          ref={el => { fileRefs.current[field.key] = el; }}
                          type="file"
                          tabIndex={-1}
                          className="sr-only"
                          multiple={field.type === 'files'}
                          onChange={e => {
                            const names = Array.from(e.target.files || []).map(f => f.name);
                            if (!names.length) return;
                            setValues(prev => {
                              if (field.type !== 'files') return { ...prev, [field.key]: names[0] };
                              const existing = String(prev[field.key] || '').trim();
                              return { ...prev, [field.key]: existing ? `${existing}\n${names.join('\n')}` : names.join('\n') };
                            });
                            e.target.value = '';
                          }}
                        />
                        <Button
                          type="button"
                          variant="outline"
                          className="shrink-0"
                          onClick={() => fileRefs.current[field.key]?.click()}
                        >
                          <Upload className="h-3.5 w-3.5" />
                          {t('pickFiles')}
                        </Button>
                      </div>
                    ) : field.type === 'select' ? (
                      <Select
                        id={id}
                        value={val}
                        onChange={e => setValues(prev => ({ ...prev, [field.key]: e.target.value }))}
                      >
                        {(field.options || []).map(opt => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </Select>
                    ) : field.type === 'boolean' ? (
                      <div className="flex items-center justify-between rounded-lg border px-3 py-2.5">
                        <Label htmlFor={id} className="cursor-pointer">
                          {field.label}
                        </Label>
                        <Switch
                          id={id}
                          checked={Boolean(val)}
                          onCheckedChange={checked => setValues(prev => ({ ...prev, [field.key]: checked }))}
                        />
                      </div>
                    ) : (
                      <Input
                        id={id}
                        type={field.type === 'number' ? 'number' : 'text'}
                        placeholder={field.placeholder}
                        value={val}
                        onChange={e => setValues(prev => ({ ...prev, [field.key]: e.target.value }))}
                      />
                    )}

                    {field.description && <p className="text-xs text-muted-foreground">{field.description}</p>}
                  </div>
                );
              })}

              <div className="grid gap-1.5">
                <Label>{t('workspaceLabel')}</Label>
                <p className="rounded-md border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
                  {t('workspaceFixed')}
                </p>
              </div>

              {/* Composer-style attachment area: images and files go through the
                  host upload service, so the model receives real image parts. */}
              <div
                className="grid gap-2"
                onDragOver={e => {
                  if (e.dataTransfer.types.includes('Files')) {
                    e.preventDefault();
                    setDragging(true);
                  }
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={e => {
                  const list = e.dataTransfer.files;
                  if (!list || !list.length) return;
                  e.preventDefault();
                  setDragging(false);
                  addFiles(list);
                }}
                onPaste={e => {
                  const list = e.clipboardData?.files;
                  if (list && list.length) addFiles(list);
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <Label>{t('attachmentsLabel')}</Label>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 text-xs"
                    onClick={() => attachmentPicker.current?.click()}
                  >
                    <Upload className="h-3.5 w-3.5" />
                    {t('addAttachment')}
                  </Button>
                </div>
                <input
                  ref={attachmentPicker}
                  type="file"
                  hidden
                  multiple
                  accept="image/png,image/jpeg,image/webp,image/gif,.pdf,.txt,.md,.csv,.xlsx,.docx,.pptx,.json,.yaml,.yml"
                  onChange={e => {
                    addFiles(e.target.files);
                    e.target.value = '';
                  }}
                />
                <div
                  className={cn(
                    'rounded-lg border border-dashed px-3 py-2.5 text-center text-xs transition-colors',
                    dragging ? 'border-primary bg-primary/5 text-foreground' : 'text-muted-foreground',
                  )}
                >
                  {t('attachHint')}
                </div>
                {attachments.length > 0 && (
                  <ul className="flex flex-wrap gap-2">
                    {attachments.map(item => (
                      <li
                        key={item.key}
                        className="relative flex items-center gap-2 rounded-lg border bg-muted/30 p-1.5 pr-7"
                      >
                        {item.isImage && item.url ? (
                          <img src={item.url} alt={item.file.name} className="h-10 w-10 rounded object-cover" />
                        ) : (
                          <span className="grid h-10 w-10 place-items-center rounded bg-muted">
                            <FileText className="h-4 w-4 text-muted-foreground" />
                          </span>
                        )}
                        <span className="max-w-[10rem] truncate text-xs" title={item.file.name}>
                          {item.file.name}
                        </span>
                        <button
                          type="button"
                          aria-label={`${t('removeAttachment')} ${item.file.name}`}
                          className="absolute right-1 top-1 rounded px-1 text-muted-foreground hover:text-foreground"
                          onClick={() => removeAttachment(item.key)}
                        >
                          ×
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            {error && (
              <p role="alert" className="rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-600 dark:text-red-400">
                {error}
              </p>
            )}

            <DialogFooter>
              <Button type="button" variant="outline" disabled={submitting} onClick={() => onOpenChange(false)}>
                {t('cancel')}
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                {submitting ? (phase || t('submitting')) : t('submitRun')}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

function TaskHistoryCard({ run, ctx, onUpdated, onToast, onArchived, t }) {
  const [expanded, setExpanded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState({});
  const [sending, setSending] = useState(false);

  function toggleOption(question, label) {
    setDraft(prev => {
      const current = prev[question.id] || { selected: [], custom: '' };
      const next = new Set(current.selected);
      if (question.multiSelect) {
        if (next.has(label)) next.delete(label);
        else next.add(label);
      } else {
        next.clear();
        next.add(label);
      }
      return { ...prev, [question.id]: { ...current, selected: [...next] } };
    });
  }

  /** Answer the live interaction (approval buttons or question input) in the plugin. */
  async function answerInteraction(decision) {
    if (!run.interaction || sending) return;
    setSending(true);
    try {
      const payload = {
        action: 'answer_interaction',
        runId: run.id,
        interactionId: run.interaction.id,
      };
      if (decision) payload.decision = decision;
      else {
        payload.answers = (run.interaction.questions || []).map(q => {
          const entry = draft[q.id] || {};
          return { id: q.id, selected: entry.selected || [], custom: entry.custom || '' };
        });
      }
      const { run: next } = await apiFetch('', payload);
      onUpdated(next);
      setDraft({});
    } catch (err) {
      onToast('error', err.message);
    } finally {
      setSending(false);
    }
  }

  /** Move this run into the archive list. */
  async function archiveRun() {
    if (busy) return;
    setBusy(true);
    try {
      const { run: next } = await apiFetch('', { action: 'archive_run', runId: run.id });
      onUpdated(next);
      onArchived?.(next.id);
      onToast('info', t('archivedToast'));
    } catch (err) {
      onToast('error', err.message);
    } finally {
      setBusy(false);
    }
  }

  /** Accept a completed run: moves it from 待验收 to 已完成. */
  async function acceptRun() {
    if (busy) return;
    setBusy(true);
    try {
      const { run: next } = await apiFetch('', { action: 'accept_run', runId: run.id });
      onUpdated(next);
    } catch (err) {
      onToast('error', err.message);
    } finally {
      setBusy(false);
    }
  }

  /** Open the bound conversation, verifying it still exists first. */
  async function jumpToChat() {
    if (busy || !run.sessionId) return;
    setBusy(true);
    try {
      const status = await apiFetch(`?action=session_status&runId=${encodeURIComponent(run.id)}`);
      if (!status.alive) {
        onToast('error', t('sessionLost'));
        const { run: next } = await apiFetch('', { action: 'reconcile', featureId: run.featureId });
        void next;
        return;
      }
      await ctx.uiWorkspace.openSession(run.sessionId);
    } catch (err) {
      onToast('error', t('sessionLost') + ' ' + (err?.message || String(err)));
    } finally {
      setBusy(false);
    }
  }

  /** Re-run the same feature with the same inputs, binding a fresh conversation. */
  async function restartRun() {
    if (busy) return;
    setBusy(true);
    try {
      const { run: next } = await apiFetch('', {
        action: 'run_feature',
        featureId: run.featureId,
        inputs: run.inputs || {},
      });
      onUpdated(next);
      if (next.sessionId) {
        await ctx.uiWorkspace.openSession(next.sessionId).catch(() => {});
      }
    } catch (err) {
      onToast('error', err.message);
    } finally {
      setBusy(false);
    }
  }

  async function cancelRun() {
    if (busy) return;
    setBusy(true);
    try {
      const { run: next } = await apiFetch('', {
        action: 'cancel_run',
        runId: run.id,
      });
      onUpdated(next);
    } catch (err) {
      onToast('error', err.message);
    } finally {
      setBusy(false);
    }
  }

  const stMeta = statusMeta[run.status] || statusMeta.cancelled;
  const engMeta = engineMeta[run.processKind] || engineMeta.prompt;

  return (
    <Card className="overflow-hidden">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <CardTitle className="text-base">{run.featureName}</CardTitle>
              <Badge variant={engMeta.badge}>{engMeta.label}</Badge>
              <Badge variant={stMeta.badge}>
                {stMeta.icon}
                {t(`status_${run.status}`)}
              </Badge>
            </div>
            <CardDescription className="text-xs">
              {new Date(run.createdAt).toLocaleString()} · {run.workspaceName || t('workspaceDefault')}
            </CardDescription>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {run.sessionId && run.status !== 'failed' && run.status !== 'cancelled' ? (
              <Button size="sm" disabled={busy} onClick={jumpToChat}>
                <MessageSquare className="h-3.5 w-3.5" />
                {t('jumpToChat')}
              </Button>
            ) : run.status === 'running' && !run.sessionId ? (
              <Button size="sm" variant="secondary" disabled>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                {t('creatingSession')}
              </Button>
            ) : null}

            {(run.status === 'running' || run.status === 'pending_human' || run.pendingKind === 'session_lost') && (
              <Button size="sm" variant="outline" disabled={busy} onClick={cancelRun}>
                {t('cancelRun')}
              </Button>
            )}

            {(run.status === 'failed' || run.status === 'cancelled') && (
              <Button size="sm" variant="outline" disabled={busy} onClick={restartRun}>
                <RefreshCw className="h-3.5 w-3.5" />
                {t('restartRun')}
              </Button>
            )}

            {run.status === 'completed' && !run.accepted && (
              <Button size="sm" disabled={busy} onClick={acceptRun}>
                <CheckCircle2 className="h-3.5 w-3.5" />
                {t('acceptRun')}
              </Button>
            )}

            {run.status === 'completed' && run.accepted && (
              <Badge variant="green" className="gap-1">
                <CheckCircle2 className="h-3 w-3" />
                {t('accepted')}
              </Badge>
            )}

            {!run.archived && (
              <Button size="sm" variant="ghost" disabled={busy} onClick={archiveRun} title={t('archive')}>
                <Archive className="h-3.5 w-3.5" />
                {t('archive')}
              </Button>
            )}
          </div>
        </div>
      </CardHeader>

      <CardContent className="grid gap-3 pt-0">
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span>{t('basisLabel')}：{run.workspaceBasis}</span>
          {run.sessionId && (
            <Badge variant="outline" className="font-mono text-[11px] font-normal">
              {t('boundSession')}: {run.sessionId.slice(0, 22)}
            </Badge>
          )}
        </div>

        {run.interaction && (
          <div className="grid gap-3 rounded-lg border border-primary/40 bg-primary/5 p-3.5">
            {run.interaction.kind === 'approval' ? (
              <>
                <p className="text-xs font-medium">
                  {t('approvalNeeded')}
                  {run.interaction.toolName ? `：${run.interaction.toolName}` : ''}
                  {run.interaction.reason ? ` · ${run.interaction.reason}` : ''}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <Button size="sm" disabled={sending} onClick={() => answerInteraction('approve')}>
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {t('approve')}
                  </Button>
                  <Button size="sm" variant="outline" disabled={sending} onClick={() => answerInteraction('reject')}>
                    <XCircle className="h-3.5 w-3.5" />
                    {t('reject')}
                  </Button>
                </div>
              </>
            ) : (
              <>
                {(run.interaction.questions || []).map(question => {
                  const entry = draft[question.id] || {};
                  return (
                    <div key={question.id} className="grid gap-1.5">
                      <p className="text-xs font-medium">
                        {question.header ? `${question.header} · ` : ''}
                        {question.question}
                      </p>
                      {question.detail && <p className="text-xs text-muted-foreground">{question.detail}</p>}
                      {question.options && question.options.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {question.options.map(opt => {
                            const active = (entry.selected || []).includes(opt.label);
                            return (
                              <Button
                                key={opt.label}
                                size="sm"
                                variant={active ? 'default' : 'outline'}
                                disabled={sending}
                                title={opt.description}
                                onClick={() => toggleOption(question, opt.label)}
                              >
                                {opt.label}
                              </Button>
                            );
                          })}
                        </div>
                      )}
                      <Input
                        className="h-8 text-xs"
                        placeholder={t('answerPlaceholder')}
                        value={entry.custom || ''}
                        disabled={sending}
                        onChange={e =>
                          setDraft(prev => ({
                            ...prev,
                            [question.id]: { selected: prev[question.id]?.selected || [], custom: e.target.value },
                          }))
                        }
                      />
                    </div>
                  );
                })}
                <div>
                  <Button size="sm" disabled={sending} onClick={() => answerInteraction()}>
                    {sending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                    {t('submitAnswer')}
                  </Button>
                </div>
              </>
            )}
          </div>
        )}

        {run.status === 'pending_human' && !run.interaction && (
          <div className="grid gap-2.5 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3.5">
            <p className="text-xs font-medium text-amber-800 dark:text-amber-300">{run.pendingReason}</p>
            <p className="text-xs text-amber-700/90 dark:text-amber-300/90">
              {run.pendingKind === 'approval' ? t('pendingApprovalHint') : t('pendingHint')}
            </p>
            {run.sessionId && (
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" disabled={busy} onClick={jumpToChat}>
                  <MessageSquare className="h-3.5 w-3.5" />
                  {t('jumpToChat')}
                </Button>
              </div>
            )}
          </div>
        )}

        {run.pendingKind === 'session_lost' && run.status !== 'pending_human' && (
          <div className="grid gap-2.5 rounded-lg border border-red-500/40 bg-red-500/10 p-3.5">
            <p className="text-xs font-medium text-red-700 dark:text-red-300">{t('sessionLost')}</p>
            <p className="text-xs text-red-600/90 dark:text-red-300/90">{t('sessionLostHint')}</p>
          </div>
        )}

        {run.error && (
          <p className="rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-600 dark:text-red-400">
            {run.error}
          </p>
        )}

        {run.output && (
          <div className="grid gap-1.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-muted-foreground">{t('outputLabel')}</span>
              <Button
                size="sm"
                variant="ghost"
                className="h-7 px-2 text-xs"
                onClick={() => {
                  Promise.resolve(navigator.clipboard?.writeText(run.output))
                    .then(() => onToast('info', t('copied')))
                    .catch(err => onToast('error', err?.message || String(err)));
                }}
              >
                <Copy className="h-3 w-3" />
                {t('copyOutput')}
              </Button>
            </div>
            <pre className="max-h-60 overflow-auto whitespace-pre-wrap break-words rounded-lg border bg-muted/40 p-3 text-xs leading-relaxed">
              {run.output}
            </pre>
          </div>
        )}

        {run.deliverables?.length > 0 && (
          <div className="grid gap-1">
            <span className="text-xs font-medium text-muted-foreground">{t('deliverables')}</span>
            {run.deliverables.map((d, i) => (
              <a
                key={i}
                href={`/api/file?path=${encodeURIComponent(d.path)}`}
                target="_blank"
                rel="noreferrer"
                className="truncate text-xs text-primary underline-offset-4 hover:underline"
              >
                {d.path}
              </a>
            ))}
          </div>
        )}

        {run.steps?.length > 0 && (
          <div>
            <button
              type="button"
              className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
              onClick={() => setExpanded(v => !v)}
            >
              {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
              {t('stepsToggle')} ({run.steps.length})
            </button>
            {expanded && (
              <ul className="mt-2 grid gap-1.5">
                {run.steps.map(st => {
                  const sMeta = statusMeta[st.status] || statusMeta.cancelled;
                  return (
                    <li key={st.id} className="rounded-md border bg-muted/20 px-3 py-2 text-xs">
                      <div className="flex items-center justify-between gap-2 font-medium">
                        <span>{st.title}</span>
                        <Badge variant={sMeta.badge}>{t(`status_${st.status}`)}</Badge>
                      </div>
                      <p className="mt-0.5 break-all text-muted-foreground">{st.basis}</p>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function Page({ ctx, t, portalContainer }) {
  const [features, setFeatures] = useState([]);
  const [diagnostics, setDiagnostics] = useState([]);
  const [runs, setRuns] = useState([]);

  const [loading, setLoading] = useState(true);
  const [reloading, setReloading] = useState(false);
  const [toast, setToast] = useState(null);

  const [activeTab, setActiveTab] = useState('cards'); // 'cards' | 'history'
  const [cardSearch, setCardSearch] = useState('');
  const [runSearch, setRunSearch] = useState('');
  const [formFeature, setFormFeature] = useState(null);

  const [specOpen, setSpecOpen] = useState(false);
  const [specData, setSpecData] = useState(null);
  const [specError, setSpecError] = useState('');

  const toastTimer = useRef(null);

  function showToast(kind, text) {
    setToast({ kind, text });
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 4000);
  }

  useEffect(() => () => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
  }, []);

  async function loadAll() {
    setLoading(true);
    try {
      const [featData, runsData] = await Promise.all([
        apiFetch('?action=features'),
        apiFetch('?action=runs'),
      ]);
      setFeatures(featData.features || []);
      setDiagnostics(featData.diagnostics || []);
      setRuns(runsData.runs || []);
    } catch (err) {
      showToast('error', err.message);
    } finally {
      setLoading(false);
    }
    void loadModels();
  }

  useEffect(() => {
    void loadAll();
  }, []);

  // Poll live runs when any run is still executing
  const hasRunning = useMemo(
    () => runs.some(r => r.status === 'running' || r.status === 'pending_human'),
    [runs],
  );
  useEffect(() => {
    if (!hasRunning) return;
    const timer = setInterval(async () => {
      try {
        const data = await apiFetch('?action=runs');
        setRuns(data.runs || []);
      } catch {
        // ignore transient poll error
      }
    }, 1200);
    return () => clearInterval(timer);
  }, [hasRunning]);

  async function handleReload() {
    setReloading(true);
    try {
      const data = await apiFetch('', { action: 'reload' });
      setFeatures(data.features || []);
      setDiagnostics(data.diagnostics || []);
      showToast('info', `${t('reload')} ✓`);
    } catch (err) {
      showToast('error', err.message);
    } finally {
      setReloading(false);
    }
  }

  async function openSpec() {
    setSpecError('');
    setSpecOpen(true);
    try {
      const data = await apiFetch('?action=spec');
      setSpecData(data);
    } catch (err) {
      setSpecError(err.message);
    }
  }

  const groups = useMemo(() => {
    const q = cardSearch.trim().toLowerCase();
    const filtered = features.filter(
      f => !q || [f.name, f.description, f.category, f.id].join(' ').toLowerCase().includes(q),
    );
    const map = new Map();
    for (const f of filtered) {
      const cat = f.category || '通用';
      if (!map.has(cat)) map.set(cat, []);
      map.get(cat).push(f);
    }
    return [...map.entries()];
  }, [features, cardSearch]);

  const [runStage, setRunStage] = useState('all');
  const [archiveOpen, setArchiveOpen] = useState(false);
  /** Which archived run is awaiting an inline second click; null means none. */
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);

  // ---- Model selector (reads ctx.llm through the plugin's host route) ----
  const [modelInfo, setModelInfo] = useState({ current: null, providers: [] });
  const [modelBusy, setModelBusy] = useState(false);

  const modelOptions = useMemo(
    () => (modelInfo.providers || []).filter(p => (p.models || []).length > 0),
    [modelInfo],
  );

  const currentModelKey = modelInfo.current
    ? `${modelInfo.current.provider}::${modelInfo.current.model}`
    : '';

  async function loadModels() {
    try {
      const data = await apiFetch('?action=models');
      setModelInfo({ current: data.current || null, providers: data.providers || [] });
    } catch {
      // A missing model service leaves the selector empty rather than failing the page.
    }
  }

  async function handleModelChange(key) {
    if (!key || modelBusy) return;
    const [provider, model] = key.split('::');
    setModelBusy(true);
    try {
      const data = await apiFetch('', { action: 'select_model', provider, model });
      setModelInfo(prev => ({ ...prev, current: data.current || { provider, model } }));
      showToast('info', t('modelSwitched'));
    } catch (err) {
      showToast('error', err.message);
      void loadModels();
    } finally {
      setModelBusy(false);
    }
  }

  /** Restore an archived run back to the live task list. */
  async function unarchiveRun(runId) {
    try {
      const { run: next } = await apiFetch('', { action: 'unarchive_run', runId });
      setRuns(prev => prev.map(r => (r.id === next.id ? next : r)));
      showToast('info', t('restoredToast'));
    } catch (err) {
      showToast('error', err.message);
    }
  }

  /** Permanently delete the archived run together with its conversation. */
  async function deleteRun(runId) {
    try {
      await apiFetch('', { action: 'delete_run', runId });
      setRuns(prev => prev.filter(r => r.id !== runId));
      setConfirmDeleteId(null);
      showToast('info', t('deletedToast'));
    } catch (err) {
      showToast('error', err.message);
    }
  }

  const stageOf = run => {
    if (run.status === 'running') return 'running';
    if (run.status === 'pending_human') return 'pending';
    if (run.status === 'completed') return run.accepted ? 'done' : 'review';
    return 'other';
  };

  const stageCounts = useMemo(() => {
    const live = runs.filter(r => !r.archived);
    const counts = { all: live.length, running: 0, pending: 0, review: 0, done: 0 };
    for (const r of live) {
      const stage = stageOf(r);
      if (stage in counts) counts[stage] += 1;
    }
    return counts;
  }, [runs]);

  const archivedRuns = useMemo(
    () => runs.filter(r => r.archived).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    [runs],
  );

  /** Runs shown in the task list: everything not archived. */
  const liveRunCount = runs.length - archivedRuns.length;

  const filteredRuns = useMemo(() => {
    const q = runSearch.trim().toLowerCase();
    return runs.filter(r => {
      if (r.archived) return false;
      if (runStage !== 'all' && stageOf(r) !== runStage) return false;
      if (!q) return true;
      return [r.featureName, r.workspaceName, r.workspaceBasis, r.output, r.status]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [runs, runSearch, runStage]);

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
          <div className="ml-1 flex items-end gap-1.5 self-end pb-0.5">
            <Cpu className="mb-2 h-3.5 w-3.5 text-muted-foreground" />
            <Select
              aria-label={t('modelLabel')}
              title={t('modelLabel')}
              className="h-8 w-52 text-xs"
              value={currentModelKey}
              disabled={modelBusy || modelOptions.length === 0}
              onChange={e => handleModelChange(e.target.value)}
            >
              {modelOptions.length === 0 && <option value="">{t('modelUnavailable')}</option>}
              {modelOptions.map(group => (
                <optgroup key={group.id} label={group.name}>
                  {group.models.map(m => (
                    <option key={`${group.id}::${m.id}`} value={`${group.id}::${m.id}`}>
                      {m.name}
                    </option>
                  ))}
                </optgroup>
              ))}
            </Select>
          </div>
        </div>

        <TabsList>
          <TabsTrigger value="cards">
            <LayoutGrid className="h-3.5 w-3.5" />
            {t('tabCards')}
            <Badge variant="secondary" className="ml-0.5 px-1.5 py-0 text-[11px]">
              {features.length}
            </Badge>
          </TabsTrigger>
          <TabsTrigger value="history">
            {hasRunning ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <History className="h-3.5 w-3.5" />}
            {t('tabHistory')}
            <Badge variant="secondary" className="ml-0.5 px-1.5 py-0 text-[11px]">
              {liveRunCount}
            </Badge>
          </TabsTrigger>
        </TabsList>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="search"
              placeholder={activeTab === 'cards' ? t('searchCards') : t('searchRuns')}
              value={activeTab === 'cards' ? cardSearch : runSearch}
              onChange={e => (activeTab === 'cards' ? setCardSearch(e.target.value) : setRunSearch(e.target.value))}
              className="w-56 pl-8"
            />
          </div>
          <Button
            variant="outline"
            size="icon"
            disabled={reloading}
            onClick={handleReload}
            title={t('reload')}
            aria-label={t('reload')}
          >
            <RefreshCw className={cn('h-4 w-4', reloading && 'animate-spin')} />
          </Button>
          <Button variant="outline" size="sm" onClick={openSpec}>
            <BookOpen className="h-3.5 w-3.5" />
            {t('spec')}
          </Button>
          <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setArchiveOpen(true)}>
            <Archive className="h-3.5 w-3.5" />
            {t('archiveList')}
            <Badge
              variant={archivedRuns.length > 0 ? 'secondary' : 'outline'}
              className="ml-0.5 px-1.5 py-0 text-[11px]"
            >
              {archivedRuns.length}
            </Badge>
          </Button>
        </div>
      </header>

      {toast && (
        <div
          role={toast.kind === 'error' ? 'alert' : 'status'}
          className={cn(
            'mx-7 mt-3 rounded-lg border px-4 py-2 text-xs font-medium',
            toast.kind === 'error'
              ? 'border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-400'
              : 'border-border bg-muted text-foreground',
          )}
        >
          {toast.text}
        </div>
      )}

      {/* Main Content */}
      <main className="min-h-0 flex-1 overflow-auto px-7 py-6">
        <TabsContent value="cards" className="mt-0">
          {loading ? (
            <div className="grid place-items-center py-24">
              <Spinner className="h-6 w-6 text-muted-foreground" />
            </div>
          ) : groups.length === 0 ? (
            <div className="grid place-items-center py-24 text-muted-foreground">
              <div className="grid justify-items-center gap-3">
                <FileText className="h-8 w-8" />
                <p className="text-sm">{features.length === 0 ? t('emptyFeatures') : t('noMatch')}</p>
              </div>
            </div>
          ) : (
            groups.map(([cat, items]) => (
              <section key={cat} className="mb-8">
                <div className="mb-3 flex items-baseline gap-2.5">
                  <h2 className="text-sm font-semibold tracking-tight">{cat}</h2>
                  <span className="text-xs text-muted-foreground">{items.length}</span>
                </div>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
                  {items.map(f => {
                    const meta = engineMeta[f.process.kind] || engineMeta.prompt;
                    return (
                      <Card
                        key={f.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => setFormFeature(f)}
                        onKeyDown={e => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setFormFeature(f);
                          }
                        }}
                        className="group flex cursor-pointer flex-col justify-between transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <CardHeader className="pb-2">
                          <div className="flex items-start justify-between gap-2">
                            <CardTitle className="text-sm leading-snug">{f.name}</CardTitle>
                            <Badge variant={meta.badge}>{meta.label}</Badge>
                          </div>
                        </CardHeader>
                        <CardContent className="pb-3">
                          <CardDescription className="line-clamp-2 min-h-[2.5rem] text-xs leading-relaxed">
                            {f.description || '\u00A0'}
                          </CardDescription>
                        </CardContent>
                        <CardFooter className="pt-0 text-xs font-medium text-muted-foreground transition-colors group-hover:text-primary">
                          <span>{t('cardCta')}</span>
                          <ArrowRight className="ml-1 h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                        </CardFooter>
                      </Card>
                    );
                  })}
                </div>
              </section>
            ))
          )}

          {diagnostics.length > 0 && (
            <Card className="mt-2 border-red-500/30 p-4">
              <p className="text-xs font-semibold text-red-600 dark:text-red-400">
                {t('diagTitle')}（{diagnostics.length}）
              </p>
              {diagnostics.map((d, i) => (
                <p key={i} className="mt-1 break-all text-xs text-red-600/90 dark:text-red-400/90">
                  {d.filePath}: {d.errors.join('; ')}
                </p>
              ))}
            </Card>
          )}
        </TabsContent>

        <TabsContent value="history" className="mt-0">
          <div className="mb-4 flex flex-wrap items-center gap-2">
            {[
              ['all', t('stageAll'), stageCounts.all],
              ['running', t('stageRunning'), stageCounts.running],
              ['pending', t('stagePending'), stageCounts.pending],
              ['review', t('stageReview'), stageCounts.review],
              ['done', t('stageDone'), stageCounts.done],
            ].map(([key, label, count]) => (
              <Button
                key={key}
                size="sm"
                variant={runStage === key ? 'default' : 'outline'}
                onClick={() => setRunStage(key)}
                className="gap-1.5"
              >
                {label}
                {count > 0 && (
                  <Badge
                    variant={runStage === key ? 'secondary' : 'outline'}
                    className="ml-0.5 px-1.5 py-0 text-[11px]"
                  >
                    {count}
                  </Badge>
                )}
              </Button>
            ))}
          </div>

          {filteredRuns.length === 0 ? (
            <div className="grid place-items-center py-24 text-muted-foreground">
              <div className="grid justify-items-center gap-3">
                <FolderOpen className="h-8 w-8" />
                <p className="text-sm">
                  {liveRunCount === 0 ? t('emptyRuns') : runStage === 'all' ? t('noMatch') : t('stageEmpty')}
                </p>
              </div>
            </div>
          ) : (
            <div className="mx-auto grid max-w-4xl gap-4">
              {filteredRuns.map(run => (
                <TaskHistoryCard
                  key={run.id}
                  run={run}
                  ctx={ctx}
                  t={t}
                  onToast={showToast}
                  onUpdated={updated => setRuns(prev => prev.map(r => (r.id === updated.id ? updated : r)))}
                  onArchived={() => {}}
                />
              ))}
            </div>
          )}
        </TabsContent>
      </main>

      {/* Feature Form Dialog */}
      <FeatureFormDialog
        feature={formFeature}
        open={Boolean(formFeature)}
        ctx={ctx}
        onOpenChange={open => { if (!open) setFormFeature(null); }}
        portalContainer={portalContainer}
        t={t}
        onCreated={run => {
          setRuns(prev => [run, ...prev.filter(r => r.id !== run.id)]);
          setActiveTab('history');
          showToast('info', t('submittedToast'));
        }}
      />

      {/* Spec Sheet */}
      <Sheet open={specOpen} onOpenChange={setSpecOpen}>
        <SheetContent container={portalContainer} className="max-w-2xl">
          <SheetHeader>
            <SheetTitle>{t('specTitle')}</SheetTitle>
            <SheetDescription>{t('specDesc')}</SheetDescription>
          </SheetHeader>
          {specError ? (
            <p role="alert" className="rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-600 dark:text-red-400">
              {specError}
            </p>
          ) : specData ? (
            <div className="grid gap-3">
              <p className="break-all text-xs text-muted-foreground">{specData.specPath}</p>
              <pre className="max-h-[calc(100dvh-180px)] overflow-auto whitespace-pre-wrap break-words rounded-lg border bg-muted/40 p-4 text-xs leading-relaxed">
                {specData.content}
              </pre>
            </div>
          ) : (
            <div className="py-8 text-center">
              <Spinner />
            </div>
          )}
        </SheetContent>
      </Sheet>

      {/* Archive Sheet */}
      <Sheet open={archiveOpen} onOpenChange={open => { setArchiveOpen(open); if (!open) setConfirmDeleteId(null); }}>
        <SheetContent container={portalContainer}>
          <SheetHeader>
            <SheetTitle>{t('archiveList')}</SheetTitle>
            <SheetDescription>{t('archiveHint')}</SheetDescription>
          </SheetHeader>
          {archivedRuns.length === 0 ? (
            <div className="grid place-items-center py-16 text-muted-foreground">
              <div className="grid justify-items-center gap-3">
                <Archive className="h-8 w-8" />
                <p className="text-sm">{t('archiveEmpty')}</p>
              </div>
            </div>
          ) : (
            <ul className="grid gap-2.5">
              {archivedRuns.map(run => {
                const stMeta = statusMeta[run.status] || statusMeta.cancelled;
                return (
                  <li key={run.id} className="rounded-lg border bg-card p-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-sm font-medium">{run.featureName}</span>
                          <Badge variant={stMeta.badge}>{t(`status_${run.status}`)}</Badge>
                        </div>
                        <p className="text-[11px] text-muted-foreground">
                          {new Date(run.createdAt).toLocaleString()} · {run.workspaceName || t('workspaceDefault')}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => unarchiveRun(run.id)}
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          {t('restore')}
                        </Button>
                        {confirmDeleteId === run.id ? (
                          <Button
                            size="sm"
                            className="bg-red-700 text-white hover:bg-red-800"
                            onClick={() => deleteRun(run.id)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            {t('deleteForever')}
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            variant="outline"
                            className="text-red-600 hover:text-red-600 dark:text-red-400"
                            onClick={() => setConfirmDeleteId(run.id)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            {t('deleteConversation')}
                          </Button>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </SheetContent>
      </Sheet>

    </Tabs>
  );
}

function ThemedWorkbench({ ctx, t }) {
  const rootRef = useRef(null);
  const [container, setContainer] = useState(null);

  useSyncExternalStore(
    f => ctx.locale.subscribe(f),
    () => ctx.locale.getSnapshot(),
    () => ctx.locale.getSnapshot(),
  );
  const themeSnap = useSyncExternalStore(
    f => ctx.on('theme/change', f),
    () => ctx.theme.getTheme(),
    () => ctx.theme.getTheme(),
  );
  const dark = themeSnap?.active?.colorScheme === 'dark';

  useEffect(() => {
    setContainer(rootRef.current);
  }, []);

  return (
    <div ref={rootRef} className={cn('yw-root', dark && 'dark')}>
      <style>{twCss}</style>
      <Page ctx={ctx} t={t} portalContainer={container} />
    </div>
  );
}

export default ThemedWorkbench;
