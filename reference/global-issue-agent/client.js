window.__ModuleLoader__.load({
  id: '@local/dsh-global-issue-agent',
  factory(require) {
    const {
      Component,
      createElement: h,
      useEffect,
      useMemo,
      useRef,
      useState,
      useSyncExternalStore,
    } = require('react');

    const panelId = 'global-issue-agent';
    const apiUrl = '/api/global-issue-agent/v1';
    const DRAFT_CARDS_KEY = `${panelId}:attached-cards:v1`;
    const DRAFT_PROMPT_KEY = `${panelId}:draft-prompt:v1`;
    const POLL_INTERVAL_MS = 2500;
    const PREVIEW_WAIT_MS = 3000;

    let persistentNotice = '';

    const ARTIFACT_TYPE_OPTIONS = [
      { value: 'word', labelZh: 'Word (.docx)', labelEn: 'Word (.docx)' },
      { value: 'excel', labelZh: 'Excel (.xlsx)', labelEn: 'Excel (.xlsx)' },
      { value: 'ppt', labelZh: 'PPT (.pptx)', labelEn: 'PPT (.pptx)' },
      { value: 'pdf', labelZh: 'PDF (.pdf)', labelEn: 'PDF (.pdf)' },
      { value: 'markdown', labelZh: 'Markdown (.md)', labelEn: 'Markdown (.md)' },
      { value: 'html', labelZh: 'HTML (.html)', labelEn: 'HTML (.html)' },
      { value: 'code', labelZh: '代码 / 脚本', labelEn: 'Code / Script' },
      { value: 'image', labelZh: '图片', labelEn: 'Image' },
      { value: 'text', labelZh: '纯文本', labelEn: 'Plain Text' },
      { value: 'other', labelZh: '其他', labelEn: 'Other' },
    ];

    const FALLBACK_UI_SCHEMA = {
      header: {
        title: 'Agent全局任务代理',
        titleEn: 'Agent Global Task Proxy',
        modelPrefix: '已配置模型',
        modelPrefixEn: 'Model',
        configButton: '配置',
        configButtonEn: 'Settings',
      },
      layout: { type: 'split-workbench', leftWidth: '360px', gap: '16px' },
      leftColumn: {
        queueCard: {
          title: '提案队列',
          titleEn: 'Proposals',
          subtitle: '待批优先 · 支持多选并发审批',
          subtitleEn: 'Pending first · multi-select batch approval',
          defaultFilter: 'all',
          tabs: [
            { key: 'pending_human', label: '待批', labelEn: 'Pending' },
            { key: 'running', label: '执行中', labelEn: 'Running' },
            { key: 'completed', label: '已完成', labelEn: 'Done' },
            { key: 'all', label: '全部', labelEn: 'All' },
          ],
          batchActionLabel: '批量确认推进',
          batchActionLabelEn: 'Batch Confirm',
          refreshLabel: '刷新',
          refreshLabelEn: 'Refresh',
        },
        controlCard: {
          autoAdvanceToggle: '审批后跳下一条',
          autoAdvanceToggleEn: 'Auto-next',
          primaryAction: '确认推进',
          primaryActionEn: 'Confirm & Run',
          reDispatchAction: '重新执行对话',
          reDispatchActionEn: 'Re-run Session',
        },
      },
      rightColumn: {
        detailHeader: {
          accentBar: true,
          showStepper: true,
          steps: [
            { key: 'triage', label: '分诊', labelEn: 'Triage' },
            { key: 'approval', label: '审批', labelEn: 'Approval' },
            { key: 'execute', label: '执行', labelEn: 'Execute' },
            { key: 'deliver', label: '产物', labelEn: 'Deliver' },
          ],
        },
        detailSections: [
          { id: 'deliverables', title: '输出产物', titleEn: 'Deliverables', priority: 'high', defaultOpen: true },
          { id: 'summary', title: '执行结果', titleEn: 'Execution Result', priority: 'medium', defaultOpen: true },
          { id: 'routingEvidence', title: '路由依据 (YAML)', titleEn: 'Routing Evidence (YAML)', priority: 'low', defaultOpenWhen: ['pending_human', 'failed'] },
          { id: 'auditAndFiles', title: '原始输入与审计留痕', titleEn: 'Prompt, Steps & Files', priority: 'low', defaultOpen: false },
        ],
        composerDock: {
          placeholder: '输入新的全局问题或提案，回车直接分诊与产物分析…',
          placeholderEn: 'Describe a new global issue or proposal… (Enter to triage)',
          submitLabel: '生成',
          submitLabelEn: 'Submit',
        },
      },
    };

    const PHASE_BADGES = {
      waiting_approval: { zh: '等待审批', en: 'Awaiting Approval' },
      waiting_question: { zh: '等待回答', en: 'Awaiting Answer' },
      waiting_input: { zh: '等待输入', en: 'Awaiting Input' },
      waiting_human: { zh: '等待用户决策', en: 'Awaiting Decision' },
    };

    const locales = {
      zh: {
        title: 'Agent全局任务代理',
        analyzing: '分析中',
        pending_confirm: '待确认',
        pending_human: '待批',
        dispatched: '已分发',
        running: '执行中',
        completed: '已完成',
        failed: '失败',
        emptyQueue: '当前筛选下暂无提案，可在右侧底部或顶部「新增提案」提交。',
        noSelection: '请从左侧选择一个提案查看详情与产物，或在下方直接输入新提案。',
        searchPlaceholder: '筛选提案标题、工作区…',
        selectAllPending: '全选待批',
        clearSelect: '取消选择',
        batchConfirming: '批量推进中…',
        defaultWorkspace: 'DSH 默认工作目录',
        retryTriage: '重新执行：分流与产物分析',
        analyzeArtifacts: '重新执行：AI 产物分析',
        retryDispatch: '重新执行：按当前工作区生成对话',
        moreActions: '重跑前面步骤',
        syncIssue: '同步',
        syncing: '同步中…',
        openSession: '打开对话',
        previewInDsh: 'DSH 预览',
        previewing: '打开中…',
        expectedSpecPrefix: '预期产物',
        deliverablesEmpty: '暂未检测到输出产物（执行结束后自动或手动点击「同步」提取）。',
        summaryEmpty: '会话尚未返回执行摘要。',
        sourcePresented: 'present 声明',
        sourceTool: '工具写入',
        sourceReferenced: '回复引用',
        promptLabel: '原始问题 / 提案',
        projectDirLabel: '立项目录',
        settingsTitle: '目录与模型配置',
        dataRoot: '台账与立项根目录（默认 C:\\.global_agent_proxy）',
        pickDir: '选择目录…',
        resetDefaultDir: '恢复默认',
        modelSettings: '分流与产物分析模型（默认跟随 ctx.llm）',
        useDefaultModel: '默认（跟随 ctx.llm / 宿主默认模型）',
        manualModelToggle: '手动指定 Provider / Model ID',
        providerLabel: 'Provider',
        modelIdLabel: 'Model ID',
        cancel: '取消',
        saveSettings: '保存配置',
        savingSettings: '保存中…',
        noModel: '未配置模型',
        submitting: '提交中…',
        confirming: '推进中…',
        filesUnit: '文件',
        schemaWarn: 'ui.schema.yaml 解析异常，已回退默认布局：',
        previewUnavailable: '当前环境未挂载 DSH 右侧栏文档预览服务，请先点击「打开对话」查看。',
        previewTimeout: '已打开原生对话，但右侧栏预览窗口未能及时挂载，请在对话右侧文件栏手动打开。',
        finalCheckPass: '最终校验通过',
        finalCheckFail: '最终校验未通过',
        confirmTitle: '执行前确认：输入与预期产物',
        confirmHint: '请核对目标工作区与下方预期产物清单（类型 + 文件名全匹配 + AI 分析匹配，执行后仅保留相关产物），确认后才开始执行。',
        confirmWorkspace: '目标工作区',
        expectItemsTitle: '预期产物清单（可多个）',
        addItem: '添加产物',
        noExpectItems: '尚未定义预期产物清单，AI 将按上方产物类型与要求生成；建议添加文件名以便精确匹配。',
        itemNamePlaceholder: '预期文件名（含扩展名，如：插件UI设计语言规范.docx）',
        itemDescPlaceholder: '该产物文件的内容要求',
        confirmRun: '确认并开始执行',
        newProposalButton: '＋ 新增提案',
        newProposalTitle: '新增提案',
        submitAndTriage: '提交并分诊',
        attachChip: '产物 / 附件',
        attachKindArtifact: '产物',
        attachKindInput: '输入文件',
        attachArtifactType: '产物类型',
        attachArtifactDesc: '产物说明',
        attachArtifactDescPlaceholder: '该产物的内容要求（可选）',
        attachAddFile: '添加文件',
        attachPathPlaceholder: '或输入文件路径（每行一个）',
        attachInputHint: '输入文件将随提案一起发送给执行对话',
        attachClear: '移除',
        matchedName: '名称匹配',
        matchedAi: 'AI 匹配',
        matchedType: '类型匹配',
        matchedPresented: 'present 声明',
        mdPreview: '预览',
        mdSource: '源码',
        renderErrorTitle: 'Agent全局任务代理 渲染遇到异常',
        renderErrorRetry: '重试渲染',
      },
      en: {
        title: 'Agent Global Task Proxy',
        analyzing: 'Analyzing',
        pending_confirm: 'Confirm',
        pending_human: 'Pending',
        dispatched: 'Dispatched',
        running: 'Running',
        completed: 'Done',
        failed: 'Failed',
        emptyQueue: 'No proposals in this filter. Submit a new one below or via "+ New proposal".',
        noSelection: 'Select a proposal on the left or submit a new one below.',
        searchPlaceholder: 'Filter title or workspace…',
        selectAllPending: 'Select pending',
        clearSelect: 'Clear',
        batchConfirming: 'Dispatching…',
        defaultWorkspace: 'DSH default directory',
        retryTriage: 'Re-run: Triage & Artifact Spec',
        analyzeArtifacts: 'Re-run: AI Artifact Analysis',
        retryDispatch: 'Re-run: Start Workspace Session',
        moreActions: 'Re-run prior steps',
        syncIssue: 'Sync',
        syncing: 'Syncing…',
        openSession: 'Open Chat',
        previewInDsh: 'Preview',
        previewing: 'Opening…',
        expectedSpecPrefix: 'Expected',
        deliverablesEmpty: 'No output deliverables detected yet. Click Sync once finished.',
        summaryEmpty: 'No execution summary yet.',
        sourcePresented: 'presented',
        sourceTool: 'written',
        sourceReferenced: 'referenced',
        promptLabel: 'Original Prompt',
        projectDirLabel: 'Project Folder',
        settingsTitle: 'Directory & Model Settings',
        dataRoot: 'Data Root (default C:\\.global_agent_proxy)',
        pickDir: 'Browse…',
        resetDefaultDir: 'Reset Default',
        modelSettings: 'Triage Model (defaults to ctx.llm)',
        useDefaultModel: 'Default (follow ctx.llm / host default)',
        manualModelToggle: 'Enter Provider / Model ID manually',
        providerLabel: 'Provider',
        modelIdLabel: 'Model ID',
        cancel: 'Cancel',
        saveSettings: 'Save Settings',
        savingSettings: 'Saving…',
        noModel: 'No model',
        submitting: 'Submitting…',
        confirming: 'Running…',
        filesUnit: 'files',
        schemaWarn: 'ui.schema.yaml parse error, using fallback layout: ',
        previewUnavailable: 'DSH right-sidebar preview is unavailable in this profile.',
        previewTimeout: 'Opened conversation, but right-sidebar preview did not mount in time.',
        finalCheckPass: 'Final validation passed',
        finalCheckFail: 'Final validation failed',
        confirmTitle: 'Pre-execution check: input & expected deliverables',
        confirmHint: 'Review the target workspace and expected deliverables below (type + exact name + AI matching; only related outputs are kept). Execution starts after confirmation.',
        confirmWorkspace: 'Target workspace',
        expectItemsTitle: 'Expected deliverables (multiple allowed)',
        addItem: 'Add deliverable',
        noExpectItems: 'No expected deliverables defined yet; the agent will follow the type and requirement above. Adding file names enables exact matching.',
        itemNamePlaceholder: 'Expected file name (with extension, e.g. report.docx)',
        itemDescPlaceholder: 'Content requirement of this deliverable',
        confirmRun: 'Confirm & Start',
        newProposalButton: '＋ New proposal',
        newProposalTitle: 'New proposal',
        submitAndTriage: 'Submit & Triage',
        attachChip: 'Artifact / Attachment',
        attachKindArtifact: 'Artifact',
        attachKindInput: 'Input files',
        attachArtifactType: 'Artifact type',
        attachArtifactDesc: 'Artifact description',
        attachArtifactDescPlaceholder: 'Content requirement of this artifact (optional)',
        attachAddFile: 'Add files',
        attachPathPlaceholder: 'or enter file paths (one per line)',
        attachInputHint: 'Input files will be sent to the execution conversation with the proposal',
        attachClear: 'Remove',
        matchedName: 'name match',
        matchedAi: 'AI match',
        matchedType: 'type match',
        matchedPresented: 'presented',
        mdPreview: 'Preview',
        mdSource: 'Source',
        renderErrorTitle: 'Agent Global Task Proxy encountered a render error',
        renderErrorRetry: 'Retry',
      },
    };

    const css = `
      .gia-shell {
        box-sizing: border-box; flex: 1; height: 100%; min-height: 0; overflow: hidden;
        display: grid; grid-template-rows: auto auto minmax(0, 1fr);
        color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-base);
      }
      .gia-topbar {
        display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap;
        padding: 12px 20px 12px calc(20px + var(--dsh-frame-leading-clearance, 0px));
        border-bottom: 1px solid var(--dsw-alias-border-l1);
      }
      .gia-brand { display: flex; align-items: center; gap: 9px; min-width: 0; }
      .gia-brand-icon {
        display: inline-flex; align-items: center; justify-content: center; flex: none;
        width: 26px; height: 26px; border-radius: 7px;
        color: var(--dsw-alias-brand-primary);
        background: var(--dsw-alias-card-fill, var(--dsw-alias-bg-layer-1));
        border: 1px solid var(--dsw-alias-border-l1);
      }
      .gia-brand h1 { margin: 0; font-size: 1rem; font-weight: 600; }
      .gia-top-right { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
      .gia-model-dot {
        display: inline-flex; align-items: center; gap: 6px;
        font-size: .8rem; color: var(--dsw-alias-label-secondary);
      }
      .gia-model-dot::before {
        content: ''; width: 7px; height: 7px; border-radius: 999px;
        background: var(--dsw-alias-state-success-primary);
      }
      .gia-notice-bar {
        display: grid; gap: 4px;
      }
      .gia-notice-bar[data-visible=true] {
        padding: 8px 20px 0;
      }
      .gia-workbench {
        min-height: 0; overflow: hidden; padding: 16px 20px;
        display: grid; grid-template-columns: minmax(290px, var(--gia-left-width, 360px)) minmax(0, 1fr);
        gap: var(--gia-gap, 16px);
      }
      @media (max-width: 880px) {
        .gia-workbench { grid-template-columns: 1fr; overflow: auto; }
        .gia-queue-card { max-height: 44vh; }
      }
      .gia-left-col {
        min-height: 0; display: grid; grid-template-rows: minmax(0, 1fr); gap: 14px;
      }
      .gia-card-surface {
        min-width: 0; min-height: 0;
        background: var(--dsw-alias-card-fill, var(--dsw-alias-bg-layer-1));
        border: 1px solid var(--dsw-alias-border-l1);
        border-radius: 12px;
      }
      .gia-queue-card {
        display: grid; grid-template-rows: auto auto minmax(0, 1fr) auto;
        padding: 12px 14px; gap: 10px;
      }
      .gia-pills {
        display: flex; gap: 4px; flex-wrap: wrap;
        padding: 3px; border-radius: 9px; background: var(--dsw-alias-bg-base);
        border: 1px solid var(--dsw-alias-border-l1);
      }
      .gia-pill-tab {
        flex: 1 1 auto; border: none; background: transparent; color: var(--dsw-alias-label-secondary);
        border-radius: 7px; padding: 5px 8px; font: inherit; font-size: .8rem; cursor: pointer; white-space: nowrap;
      }
      .gia-pill-tab[aria-selected=true] {
        background: var(--dsw-alias-brand-primary);
        color: var(--dsw-alias-label-primary-foreground, #fff);
        font-weight: 600;
      }
      .gia-queue-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
      .gia-queue-head h2 { margin: 0; font-size: .92rem; }
      .gia-queue-sub { margin: 2px 0 0; font-size: .74rem; color: var(--dsw-alias-label-secondary); }
      .gia-queue-scroll { overflow: auto; display: grid; gap: 4px; align-content: start; padding-right: 2px; }
      .gia-q-item {
        display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: 8px;
        padding: 8px 9px; border-radius: 8px; cursor: pointer;
        border: 1px solid transparent; background: transparent;
      }
      .gia-q-item:hover, .gia-q-item:focus-visible {
        background: var(--dsw-alias-interactive-bg-hover, var(--dsw-alias-bg-layer-2));
        outline: none;
      }
      .gia-q-item[data-selected=true] {
        background: var(--dsw-alias-interactive-bg-hover, var(--dsw-alias-bg-layer-2));
        border-color: var(--dsw-alias-brand-primary);
      }
      .gia-q-main { min-width: 0; display: grid; gap: 2px; }
      .gia-q-title {
        font-size: .85rem; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
      }
      .gia-q-sub {
        font-size: .75rem; color: var(--dsw-alias-label-secondary);
        white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
      }
      .gia-q-badge {
        font-size: .72rem; padding: 2px 7px; border-radius: 999px; white-space: nowrap;
        border: 1px solid var(--dsw-alias-border-l2); color: var(--dsw-alias-label-secondary);
      }
      .gia-q-badge[data-status="pending_human"],
      .gia-q-badge[data-status="pending_confirm"] {
        color: var(--dsw-alias-state-warn-primary); border-color: var(--dsw-alias-state-warn-primary);
      }
      .gia-q-badge[data-status="analyzing"],
      .gia-q-badge[data-status="dispatched"],
      .gia-q-badge[data-status="running"] {
        color: var(--dsw-alias-brand-primary); border-color: var(--dsw-alias-brand-primary);
      }
      .gia-q-badge[data-status="completed"] { color: var(--dsw-alias-state-success-primary); }
      .gia-q-badge[data-status="failed"] {
        color: var(--dsw-alias-state-error-primary); border-color: var(--dsw-alias-state-error-primary);
      }
      .gia-q-badge[data-phase="waiting"], .gia-detail-badge[data-phase="waiting"] {
        color: var(--dsw-alias-state-warn-primary); border-color: var(--dsw-alias-state-warn-primary);
      }
      .gia-run-card {
        padding: 10px 18px; display: grid; gap: 8px;
        border-top: 1px solid var(--dsw-alias-border-l1);
        background: var(--dsw-alias-card-fill, var(--dsw-alias-bg-layer-1));
      }
      .gia-field-label { display: block; font-size: .75rem; color: var(--dsw-alias-label-secondary); margin-bottom: 3px; }
      .gia-two-col { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
      .gia-right-card {
        display: grid; grid-template-rows: auto minmax(0, 1fr) auto auto; overflow: hidden;
      }
      .gia-detail-header {
        display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap;
        padding: 13px 18px; border-bottom: 1px solid var(--dsw-alias-border-l1);
      }
      .gia-detail-title-wrap { display: flex; align-items: center; gap: 10px; min-width: 0; flex: 1 1 260px; }
      .gia-accent-bar { width: 3px; height: 18px; border-radius: 2px; background: var(--dsw-alias-brand-primary); flex: none; }
      .gia-detail-title { margin: 0; font-size: 1rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .gia-stepper { display: flex; align-items: center; gap: 6px; font-size: .75rem; color: var(--dsw-alias-label-secondary); flex-wrap: wrap; }
      .gia-step-chip { padding: 1px 6px; border-radius: 5px; border: 1px solid var(--dsw-alias-border-l1); }
      .gia-step-chip[data-state="done"] { color: var(--dsw-alias-state-success-primary); border-color: var(--dsw-alias-state-success-primary); }
      .gia-step-chip[data-state="active"] { color: var(--dsw-alias-brand-primary); border-color: var(--dsw-alias-brand-primary); font-weight: 600; }
      .gia-step-chip[data-state="warn"] { color: var(--dsw-alias-state-warn-primary); border-color: var(--dsw-alias-state-warn-primary); font-weight: 600; }
      .gia-step-chip[data-state="error"] { color: var(--dsw-alias-state-error-primary); border-color: var(--dsw-alias-state-error-primary); }
      .gia-detail-body { overflow: auto; padding: 16px 20px; display: grid; gap: 14px; align-content: start; }
      .gia-section-high {
        padding: 12px 14px; border-radius: 10px;
        background: var(--dsw-alias-bg-base);
        border: 1px solid var(--dsw-alias-border-l1); display: grid; gap: 8px;
      }
      .gia-section-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; }
      .gia-section-head strong { font-size: .88rem; }
      .gia-spec-line { font-size: .82rem; color: var(--dsw-alias-label-secondary); display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
      .gia-tag {
        display: inline-flex; align-items: center; padding: 1px 7px; border-radius: 5px; font-size: .74rem;
        background: var(--dsw-alias-card-fill, var(--dsw-alias-bg-layer-1));
        border: 1px solid var(--dsw-alias-border-l2); color: var(--dsw-alias-label-primary);
      }
      .gia-deliv-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
      .gia-deliv-item {
        display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap;
        padding: 8px 10px; border-radius: 8px;
        background: var(--dsw-alias-card-fill, var(--dsw-alias-bg-layer-1));
        border: 1px solid var(--dsw-alias-border-l1);
      }
      .gia-deliv-meta { min-width: 0; flex: 1 1 220px; display: grid; gap: 2px; }
      .gia-deliv-name { font-size: .85rem; font-weight: 600; }
      .gia-deliv-path { font-size: .75rem; color: var(--dsw-alias-label-secondary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .gia-summary-prose {
        font-size: .9rem; line-height: 1.65; color: var(--dsw-alias-label-primary);
      }
      .gia-md h1, .gia-md h2, .gia-md h3, .gia-md h4 { margin: .8em 0 .4em; line-height: 1.35; }
      .gia-md h1 { font-size: 1.2rem; } .gia-md h2 { font-size: 1.1rem; } .gia-md h3 { font-size: 1rem; } .gia-md h4 { font-size: .95rem; }
      .gia-md p { margin: .45em 0; }
      .gia-md ul, .gia-md ol { margin: .45em 0; padding-left: 1.4em; }
      .gia-md li { margin: .2em 0; }
      .gia-md code {
        font-family: var(--ds-font-family-code, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace);
        font-size: .82em; padding: 1px 5px; border-radius: 4px;
        background: var(--dsw-alias-bg-base); border: 1px solid var(--dsw-alias-border-l1);
      }
      .gia-md pre {
        margin: .6em 0; padding: 9px 11px; border-radius: 8px; overflow: auto;
        background: var(--dsw-alias-bg-base); border: 1px solid var(--dsw-alias-border-l1);
      }
      .gia-md pre code { padding: 0; border: none; background: transparent; }
      .gia-md blockquote {
        margin: .5em 0; padding: 2px 0 2px 10px; color: var(--dsw-alias-label-secondary);
        border-left: 3px solid var(--dsw-alias-border-l2);
      }
      .gia-md a { color: var(--dsw-alias-brand-primary); }
      .gia-md table { border-collapse: collapse; margin: .6em 0; font-size: .84em; max-width: 100%; display: block; overflow-x: auto; }
      .gia-md th, .gia-md td { border: 1px solid var(--dsw-alias-border-l1); padding: 4px 9px; text-align: left; }
      .gia-md th { background: var(--dsw-alias-bg-base); font-weight: 600; }
      .gia-md hr { border: none; border-top: 1px solid var(--dsw-alias-border-l1); margin: .8em 0; }
      .gia-md-toggle { display: flex; gap: 4px; }
      .gia-md-src {
        font-family: var(--ds-font-family-code, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace);
        font-size: .8rem; white-space: pre-wrap; line-height: 1.5;
        color: var(--dsw-alias-label-primary);
      }
      .gia-low-section {
        border-top: 1px solid var(--dsw-alias-border-l1); padding-top: 10px;
        font-size: .82rem; color: var(--dsw-alias-label-secondary);
      }
      .gia-low-section summary { cursor: pointer; font-weight: 500; }
      .gia-yaml {
        margin: 8px 0 0; white-space: pre-wrap; padding: 9px 11px; border-radius: 8px;
        background: var(--dsw-alias-bg-base); border: 1px solid var(--dsw-alias-border-l1);
        font-family: var(--ds-font-family-code, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace);
        font-size: .8rem; line-height: 1.5; color: var(--dsw-alias-label-primary);
      }
      .gia-composer-dock {
        padding: 12px 18px 14px; border-top: 1px solid var(--dsw-alias-border-l1);
      }
      .gia-attach-strip {
        display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-bottom: 8px;
      }
      .gia-cards-strip {
        display: flex; align-items: stretch; flex-wrap: wrap; gap: 8px; margin-bottom: 8px;
      }
      .gia-cards-group { display: grid; gap: 4px; align-content: start; }
      .gia-cards-group-label {
        font-size: .7rem; color: var(--dsw-alias-label-secondary); letter-spacing: .03em;
      }
      .gia-cards-group-row { display: flex; gap: 8px; flex-wrap: wrap; }
      .gia-attach-card {
        display: grid; gap: 4px; min-width: 140px; max-width: 220px;
        padding: 7px 9px; border-radius: 9px;
        background: var(--dsw-alias-card-fill, var(--dsw-alias-bg-layer-1));
        border: 1px solid var(--dsw-alias-border-l2);
      }
      .gia-attach-card-head { display: flex; justify-content: space-between; align-items: center; gap: 6px; }
      .gia-attach-card-name {
        font-size: .78rem; font-weight: 600; color: var(--dsw-alias-label-primary);
        white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 190px;
      }
      .gia-attach-card-desc {
        font-size: .72rem; color: var(--dsw-alias-label-secondary);
        display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
      }
      .gia-attach-chip {
        display: inline-flex; align-items: center; gap: 5px; padding: 4px 10px;
        border-radius: 999px; font-size: .78rem; cursor: pointer;
        border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-base);
        color: var(--dsw-alias-label-secondary);
      }
      .gia-attach-chip[aria-pressed=true] {
        border-color: var(--dsw-alias-brand-primary);
        color: var(--dsw-alias-brand-primary); font-weight: 600;
        background: var(--dsw-alias-card-fill, var(--dsw-alias-bg-layer-1));
      }
      .gia-attach-panel {
        display: grid; gap: 6px; margin-bottom: 8px; padding: 10px 12px;
        border-radius: 10px; background: var(--dsw-alias-card-fill, var(--dsw-alias-bg-layer-1));
        border: 1px solid var(--dsw-alias-border-l1);
      }
      .gia-composer-box {
        display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: end; gap: 10px;
        padding: 8px 10px; border-radius: 10px; background: var(--dsw-alias-bg-base);
        border: 1px solid var(--dsw-alias-border-l2);
      }
      .gia-composer-box:focus-within { border-color: var(--dsw-alias-brand-primary); }
      .gia-composer-box textarea {
        border: none; background: transparent; color: var(--dsw-alias-label-primary);
        font: inherit; font-size: .88rem; resize: none; min-height: 40px; max-height: 130px; outline: none;
        overflow-y: auto;
      }
      .gia-textarea {
        box-sizing: border-box; width: 100%; min-width: 0; max-width: 100%;
        border: 1px solid var(--dsw-alias-border-l2); border-radius: 8px;
        background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary);
        font: inherit; font-size: .85rem; padding: 8px 10px; resize: vertical;
      }
      .gia-textarea:focus { outline: none; border-color: var(--dsw-alias-brand-primary); }
      .gia-btn {
        border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-base);
        color: var(--dsw-alias-label-primary); border-radius: 7px; padding: 5px 11px;
        font: inherit; font-size: .82rem; cursor: pointer; white-space: nowrap;
      }
      .gia-btn:hover:not(:disabled) { border-color: var(--dsw-alias-brand-primary); }
      .gia-btn:disabled { opacity: .5; cursor: not-allowed; }
      .gia-btn-sm { padding: 3px 9px; font-size: .77rem; }
      .gia-btn-primary {
        background: var(--dsw-alias-brand-primary);
        color: var(--dsw-alias-label-primary-foreground, #fff);
        border-color: var(--dsw-alias-brand-primary);
        font-weight: 500;
      }
      .gia-btn-group { position: relative; display: inline-flex; align-items: stretch; }
      .gia-btn-group > .gia-btn:first-child { border-top-right-radius: 0; border-bottom-right-radius: 0; }
      .gia-btn-group > .gia-btn-caret {
        border-top-left-radius: 0; border-bottom-left-radius: 0; padding: 5px 8px;
        border-left: 1px solid color-mix(in srgb, var(--dsw-alias-label-primary-foreground, #fff) 30%, transparent);
      }
      .gia-dropdown {
        position: absolute; right: 0; bottom: calc(100% + 4px); z-index: 30;
        min-width: 215px; max-width: calc(100vw - 32px);
        background: var(--dsw-alias-bg-layer-1); border: 1px solid var(--dsw-alias-border-l2);
        border-radius: 8px; padding: 4px; display: grid; gap: 2px;
      }
      .gia-dropdown-item {
        text-align: left; border: none; background: transparent; color: var(--dsw-alias-label-primary);
        padding: 7px 10px; border-radius: 6px; font: inherit; font-size: .82rem; cursor: pointer;
      }
      .gia-dropdown-item:hover:not(:disabled) {
        background: var(--dsw-alias-interactive-bg-hover, var(--dsw-alias-bg-layer-2));
      }
      .gia-select, .gia-input {
        box-sizing: border-box; width: 100%; min-width: 0; max-width: 100%;
        border: 1px solid var(--dsw-alias-border-l2); border-radius: 7px;
        background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary);
        font: inherit; font-size: .82rem; padding: 5px 8px;
      }
      .gia-row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; min-width: 0; }
      .gia-error { color: var(--dsw-alias-state-error-primary); font-size: .82rem; margin: 0; }
      .gia-warn-bar { color: var(--dsw-alias-state-warn-primary); font-size: .8rem; margin: 0; }
      .gia-modal-backdrop {
        position: fixed; inset: 0; z-index: 60;
        background: var(--dsw-alias-bg-mask-1, rgba(0, 0, 0, .45));
        display: grid; place-items: center; padding: 16px;
      }
      .gia-modal {
        width: min(560px, 100%); max-height: calc(100vh - 32px); overflow: auto;
        background: var(--dsw-alias-bg-layer-1);
        border: 1px solid var(--dsw-alias-border-l2); border-radius: 12px;
        padding: 16px 18px; display: grid; gap: 12px;
      }
    `;

    function mergeSchema(fallback, incoming) {
      if (!incoming || typeof incoming !== 'object') return fallback;
      const out = { ...fallback };
      for (const [k, v] of Object.entries(incoming)) {
        if (v === null || v === undefined) continue;
        if (Array.isArray(v)) out[k] = v;
        else if (typeof v === 'object' && typeof fallback[k] === 'object' && !Array.isArray(fallback[k])) {
          out[k] = mergeSchema(fallback[k], v);
        } else {
          out[k] = v;
        }
      }
      return out;
    }

    function pickLabel(zhText, enText, lang) {
      return lang.startsWith('zh') ? (zhText || enText) : (enText || zhText);
    }

    function escapeHtmlText(text) {
      return String(text)
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;');
    }

    function renderInlineMd(text) {
      let out = escapeHtmlText(text);
      out = out.replace(/`([^`]+)`/g, '<code>$1</code>');
      out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
      out = out.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
      out = out.replace(/\[([^\]]+)\]\((file:\/\/\/[^)]+|https?:\/\/[^)]+|\/[^)]+)\)/g, (_m, label, href) => {
        const safeHref = escapeHtmlText(href);
        if (safeHref.startsWith('file:///')) {
          return `<code>${escapeHtmlText(label)}</code>`;
        }
        return `<a href="${safeHref}" target="_blank" rel="noopener noreferrer">${escapeHtmlText(label)}</a>`;
      });
      return out;
    }

    /** Minimal markdown → HTML for the execution summary; escape first, then apply line-based rules. */
    function renderMarkdown(md) {
      const lines = String(md || '').split(/\r?\n/);
      const html = [];
      let inCode = false;
      let listType = null;
      let tableRows = [];
      let para = [];

      const closeList = () => { if (listType) { html.push(`</${listType}>`); listType = null; } };
      const closeTable = () => {
        if (!tableRows.length) return;
        const [head, ...body] = tableRows;
        html.push('<table>');
        if (head) {
          html.push('<thead><tr>');
          for (const cell of head) html.push(`<th>${renderInlineMd(cell)}</th>`);
          html.push('</tr></thead>');
        }
        if (body.length) {
          html.push('<tbody>');
          for (const row of body) {
            html.push('<tr>');
            for (const cell of row) html.push(`<td>${renderInlineMd(cell)}</td>`);
            html.push('</tr>');
          }
          html.push('</tbody>');
        }
        html.push('</table>');
        tableRows = [];
      };
      const closePara = () => {
        if (para.length) { html.push(`<p>${renderInlineMd(para.join(' '))}</p>`); para = []; }
      };

      for (const raw of lines) {
        const line = raw.replace(/\s+$/, '');
        if (line.trimStart().startsWith('```')) {
          closeList(); closeTable(); closePara();
          if (!inCode) { html.push('<pre><code>'); inCode = true; }
          else { html.push('</code></pre>'); inCode = false; }
          continue;
        }
        if (inCode) { html.push(`${escapeHtmlText(raw)}\n`); continue; }

        const heading = /^(#{1,4})\s+(.*)$/.exec(line);
        if (heading) {
          closeList(); closeTable(); closePara();
          const level = heading[1].length;
          html.push(`<h${level}>${renderInlineMd(heading[2])}</h${level}>`);
          continue;
        }
        if (/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
          closeList(); closeTable(); closePara();
          html.push('<hr>');
          continue;
        }
        if (/^\s*>/.test(line)) {
          closeList(); closeTable(); closePara();
          html.push(`<blockquote>${renderInlineMd(line.replace(/^\s*>\s?/, ''))}</blockquote>`);
          continue;
        }
        const tableRow = /^\s*\|(.+)\|\s*$/.exec(line);
        if (tableRow && !/^\s*\|[\s:|-]+\|\s*$/.test(line)) {
          closeList(); closePara();
          tableRows.push(tableRow[1].split('|').map((c) => c.trim()));
          continue;
        }
        if (/^\s*\|[\s:|-]+\|\s*$/.test(line)) continue;

        const ol = /^\s*\d+[.)]\s+(.*)$/.exec(line);
        const ul = /^\s*[-*+]\s+(.*)$/.exec(line);
        if (ol || ul) {
          closeTable(); closePara();
          const wanted = ol ? 'ol' : 'ul';
          if (listType !== wanted) { closeList(); html.push(`<${wanted}>`); listType = wanted; }
          html.push(`<li>${renderInlineMd((ol || ul)[1])}</li>`);
          continue;
        }
        if (line.trim() === '') { closeList(); closeTable(); closePara(); continue; }
        closeList(); closeTable();
        para.push(line.trim());
      }
      closeList(); closeTable(); closePara();
      if (inCode) html.push('</code></pre>');
      return html.join('');
    }

    function encodeSegment(segment) {
      return encodeURIComponent(segment).replace(/%3A/gi, ':');
    }

    function buildSessionFileAddress(sessionId, cwd, filePath) {
      const normalized = String(filePath || '').replace(/\\/g, '/').replace(/^(?:\.\/)+/, '');
      const isAbs = normalized.startsWith('/') || /^[A-Za-z]:\//.test(normalized) || normalized.startsWith('//');
      let target = normalized;
      if (isAbs && cwd) {
        const root = String(cwd).replace(/\\/g, '/').replace(/\/+$/, '');
        if (root && normalized.toLowerCase().startsWith(`${root.toLowerCase()}/`)) {
          target = normalized.slice(root.length + 1);
        }
      }
      return `dsh-resource://file/session/${encodeSegment(sessionId)}/${target.split('/').map(encodeSegment).join('/')}`;
    }

    function basenameOf(filePath) {
      const normalized = String(filePath || '').replace(/\\/g, '/');
      return normalized.slice(normalized.lastIndexOf('/') + 1) || normalized;
    }

    function classifyFileName(name) {
      const base = String(name || '').toLowerCase();
      const dot = base.lastIndexOf('.');
      const ext = dot > 0 ? base.slice(dot + 1) : '';
      const map = {
        docx: 'word',
        doc: 'word',
        xlsx: 'excel',
        csv: 'excel',
        pptx: 'ppt',
        pdf: 'pdf',
        md: 'markdown',
        html: 'html',
        png: 'image',
        jpg: 'image',
      };
      if (map[ext]) return map[ext];
      if (['js', 'mjs', 'ts', 'py', 'go', 'json', 'yaml', 'yml'].includes(ext)) return 'code';
      if (['txt', 'log'].includes(ext)) return 'text';
      return 'other';
    }

    function artifactLabel(type, lang) {
      const match = ARTIFACT_TYPE_OPTIONS.find((o) => o.value === type);
      if (!match) return type || 'other';
      return lang.startsWith('zh') ? match.labelZh : match.labelEn;
    }

    function readStoredJson(key, fallback) {
      try {
        const raw = globalThis.localStorage?.getItem(key);
        return raw ? JSON.parse(raw) : fallback;
      } catch {
        return fallback;
      }
    }

    function writeStoredJson(key, value) {
      try {
        globalThis.localStorage?.setItem(key, JSON.stringify(value));
      } catch { /* ignore when storage is unavailable */ }
    }

    function readStoredString(key, fallback = '') {
      try {
        return globalThis.localStorage?.getItem(key) || fallback;
      } catch {
        return fallback;
      }
    }

    function writeStoredString(key, value) {
      try {
        if (value) globalThis.localStorage?.setItem(key, value);
        else globalThis.localStorage?.removeItem(key);
      } catch { /* ignore when storage is unavailable */ }
    }

    function isPendingStatus(status) {
      return status === 'pending_human' || status === 'pending_confirm' || status === 'failed';
    }

    function isActiveStatus(status) {
      return status === 'analyzing' || status === 'dispatched' || status === 'running';
    }

    function stepStatesOf(issue) {
      const s = issue?.status;
      if (!s) return { triage: 'idle', approval: 'idle', execute: 'idle', deliver: 'idle' };
      if (s === 'analyzing') return { triage: 'active', approval: 'idle', execute: 'idle', deliver: 'idle' };
      if (s === 'pending_human' || s === 'pending_confirm') return { triage: 'done', approval: 'warn', execute: 'idle', deliver: 'idle' };
      if (s === 'dispatched' || s === 'running') return { triage: 'done', approval: 'done', execute: 'active', deliver: 'idle' };
      if (s === 'completed') return { triage: 'done', approval: 'done', execute: 'done', deliver: issue.deliverables?.length ? 'done' : 'active' };
      return { triage: 'done', approval: 'done', execute: 'error', deliver: 'idle' };
    }

    function sortIssuesForQueue(list) {
      const rank = { pending_human: 0, pending_confirm: 0, analyzing: 1, dispatched: 2, running: 2, failed: 3, completed: 4 };
      return [...list].sort((a, b) => (rank[a.status] ?? 9) - (rank[b.status] ?? 9) || String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    }

    async function apiRequest(body, signal) {
      const res = await fetch(apiUrl, {
        method: body ? 'POST' : 'GET',
        signal,
        cache: 'no-store',
        ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data) throw new Error(data?.error || `HTTP ${res.status}`);
      return data;
    }

    function Icon({ size = 16 }) {
      return h('svg', { width: size, height: size, viewBox: '0 0 36 36', fill: 'none', 'aria-hidden': 'true' },
        h('circle', { cx: 10.5, cy: 18, r: 3.2, stroke: 'currentColor', strokeWidth: 2.3 }),
        h('path', { d: 'M13.7 18h5.5m0 0 5.5-7m-5.5 7 5.5 7', stroke: 'currentColor', strokeWidth: 2.3, strokeLinecap: 'round', strokeLinejoin: 'round' }),
        h('circle', { cx: 26.5, cy: 10.5, r: 2.5, stroke: 'currentColor', strokeWidth: 2.3 }),
        h('circle', { cx: 26.5, cy: 25.5, r: 2.5, stroke: 'currentColor', strokeWidth: 2.3 }),
      );
    }

    class PluginErrorBoundary extends Component {
      constructor(props) {
        super(props);
        this.state = { error: null };
      }

      static getDerivedStateFromError(error) {
        return { error };
      }

      render() {
        const { error } = this.state;
        if (!error) return this.props.children;
        const { t } = this.props;
        return h('div', {
          role: 'alert',
          style: {
            boxSizing: 'border-box', padding: '24px', overflow: 'auto', height: '100%',
            color: 'var(--dsw-alias-state-error-primary)',
            background: 'var(--dsw-alias-bg-base)',
            fontFamily: 'var(--ds-font-family-code, ui-monospace, Menlo, Consolas, monospace)',
            fontSize: '.8rem', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere',
          },
        },
          h('div', { style: { fontWeight: 600, marginBottom: '8px', fontSize: '.92rem' } },
            t ? t('renderErrorTitle') : 'Render error'),
          h('div', { style: { marginBottom: '12px' } }, String(error?.message || error)),
          h('button', {
            type: 'button',
            style: {
              padding: '5px 12px', borderRadius: '7px', cursor: 'pointer',
              border: '1px solid var(--dsw-alias-border-l2)',
              background: 'var(--dsw-alias-bg-layer-1)',
              color: 'var(--dsw-alias-label-primary)',
            },
            onClick: () => this.setState({ error: null }),
          }, t ? t('renderErrorRetry') : 'Retry'),
        );
      }
    }

    function AttachCardsStrip({ cards, submitting, lang, t, onRemove }) {
      if (!cards.length) return null;
      const groups = [];
      for (const card of cards) {
        const label = card.kind === 'artifact' ? t('attachKindArtifact') : t('attachKindInput');
        const last = groups[groups.length - 1];
        if (last && last.label === label) last.cards.push(card);
        else groups.push({ label, cards: [card] });
      }
      let cardIndex = -1;
      return h('div', { className: 'gia-cards-strip', role: 'list', 'aria-label': t('attachChip') },
        groups.map((group, gi) => h('div', {
          key: `${group.label}:${gi}`,
          className: 'gia-cards-group',
          style: gi > 0 ? { marginLeft: '14px', paddingLeft: '14px', borderLeft: '1px solid var(--dsw-alias-border-l1)' } : undefined,
        },
          gi > 0 && h('div', { className: 'gia-cards-group-label' }, group.label),
          h('div', { className: 'gia-cards-group-row' },
            group.cards.map((card) => {
              cardIndex += 1;
              const idx = cardIndex;
              return h('div', { key: idx, className: 'gia-attach-card', role: 'listitem' },
                h('div', { className: 'gia-attach-card-head' },
                  h('span', { className: 'gia-tag' }, artifactLabel(card.type, lang)),
                  h('button', {
                    type: 'button',
                    className: 'gia-btn gia-btn-sm',
                    disabled: submitting,
                    'aria-label': t('attachClear'),
                    onClick: () => onRemove(idx),
                  }, '×'),
                ),
                h('div', { className: 'gia-attach-card-name' },
                  card.name || (card.kind === 'input' ? t('attachInputHint') : ''),
                ),
                card.description && h('div', { className: 'gia-attach-card-desc' }, card.description),
              );
            }),
          ),
        )),
      );
    }

    function ComposerFields({
      attachedCards,
      onRemoveCard,
      attachPanelOpen,
      onToggleAttachPanel,
      attachKind,
      onChangeAttachKind,
      draftType,
      onChangeDraftType,
      draftDesc,
      onChangeDraftDesc,
      inputPaths,
      onChangeInputPaths,
      onAddAttachCard,
      prompt,
      onChangePrompt,
      placeholder,
      submitting,
      lang,
      t,
      onSubmit,
      variant,
      composerRef,
      onCancelModal,
      submitLabel,
    }) {
      const composing = useRef(false);
      const lastCompEnd = useRef(0);
      const fileInputRef = useRef(null);

      const handleKeyDown = (e) => {
        const recentlyComposed = Date.now() - lastCompEnd.current < 50;
        if (e.key === 'Enter' && !e.shiftKey && !composing.current && !recentlyComposed && !e.nativeEvent?.isComposing && e.keyCode !== 229) {
          e.preventDefault();
          void onSubmit();
        }
      };

      const attachControls = h('div', null,
        h(AttachCardsStrip, {
          cards: attachedCards,
          submitting,
          lang,
          t,
          onRemove: onRemoveCard,
        }),
        h('div', { className: 'gia-attach-strip' },
          h('button', {
            type: 'button',
            className: 'gia-attach-chip',
            'aria-pressed': attachPanelOpen,
            disabled: submitting,
            onClick: onToggleAttachPanel,
          },
            h('span', null, '＋'),
            h('span', null, t('attachChip')),
          ),
        ),
        attachPanelOpen && h('div', { className: 'gia-attach-panel' },
          h('div', { className: 'gia-pills', role: 'tablist', style: { maxWidth: '260px' } },
            [
              { key: 'artifact', label: t('attachKindArtifact') },
              { key: 'input', label: t('attachKindInput') },
            ].map((k) => h('button', {
              key: k.key,
              type: 'button',
              role: 'tab',
              className: 'gia-pill-tab',
              'aria-selected': attachKind === k.key,
              onClick: () => onChangeAttachKind(k.key),
            }, k.label)),
          ),
          attachKind === 'artifact'
            ? h('div', { style: { display: 'grid', gap: '6px' } },
                h('div', { className: 'gia-row' },
                  h('label', { className: 'gia-field-label', style: { margin: 0, flex: '0 0 auto' } }, t('attachArtifactType')),
                  h('select', {
                    className: 'gia-select',
                    style: { flex: '1 1 200px' },
                    value: draftType,
                    disabled: submitting,
                    onChange: (e) => onChangeDraftType(e.target.value),
                  }, ARTIFACT_TYPE_OPTIONS.map((opt) =>
                    h('option', { key: opt.value, value: opt.value }, lang.startsWith('zh') ? opt.labelZh : opt.labelEn),
                  )),
                ),
                h('div', { className: 'gia-row' },
                  h('label', { className: 'gia-field-label', style: { margin: 0, flex: '0 0 auto' } }, t('attachArtifactDesc')),
                  h('input', {
                    className: 'gia-input',
                    style: { flex: '1 1 240px' },
                    value: draftDesc,
                    disabled: submitting,
                    placeholder: t('attachArtifactDescPlaceholder'),
                    onChange: (e) => onChangeDraftDesc(e.target.value),
                  }),
                  h('button', {
                    type: 'button',
                    className: 'gia-btn gia-btn-primary gia-btn-sm',
                    disabled: submitting,
                    onClick: onAddAttachCard,
                  }, t('addItem')),
                ),
              )
            : h('div', { style: { display: 'grid', gap: '6px' } },
                h('div', { className: 'gia-row' },
                  h('input', {
                    ref: fileInputRef,
                    type: 'file',
                    multiple: true,
                    hidden: true,
                    onChange: (e) => {
                      const picked = Array.from(e.target.files || []).map((f) => f.name);
                      if (picked.length) {
                        onChangeInputPaths((prev) => {
                          const existing = new Set(prev.split(/\r?\n/).map((s) => s.trim()).filter(Boolean));
                          for (const name of picked) existing.add(name);
                          return [...existing].join('\n');
                        });
                      }
                      e.target.value = '';
                    },
                  }),
                  h('button', {
                    type: 'button',
                    className: 'gia-btn gia-btn-sm',
                    disabled: submitting,
                    onClick: () => fileInputRef.current?.click(),
                  }, t('attachAddFile')),
                  h('span', { style: { fontSize: '.75rem', color: 'var(--dsw-alias-label-secondary)' } }, t('attachInputHint')),
                ),
                h('textarea', {
                  className: 'gia-textarea',
                  style: { minHeight: '52px' },
                  value: inputPaths,
                  disabled: submitting,
                  placeholder: t('attachPathPlaceholder'),
                  onChange: (e) => onChangeInputPaths(e.target.value),
                }),
                h('div', { className: 'gia-row', style: { justifyContent: 'flex-end' } },
                  h('button', {
                    type: 'button',
                    className: 'gia-btn gia-btn-primary gia-btn-sm',
                    disabled: submitting || !inputPaths.trim(),
                    onClick: onAddAttachCard,
                  }, t('addItem')),
                ),
              ),
        ),
      );

      if (variant === 'modal') {
        return h('form', { onSubmit: onSubmit, style: { display: 'grid', gap: '10px' } },
          attachControls,
          h('textarea', {
            ref: composerRef,
            className: 'gia-textarea',
            style: { minHeight: '110px' },
            value: prompt,
            disabled: submitting,
            placeholder,
            onCompositionStart: () => { composing.current = true; },
            onCompositionEnd: () => {
              composing.current = false;
              lastCompEnd.current = Date.now();
            },
            onKeyDown: handleKeyDown,
            onChange: (e) => onChangePrompt(e.target.value),
          }),
          h('div', { className: 'gia-row', style: { justifyContent: 'flex-end' } },
            h('button', { type: 'button', className: 'gia-btn', disabled: submitting, onClick: onCancelModal }, t('cancel')),
            h('button', {
              type: 'submit',
              className: 'gia-btn gia-btn-primary',
              disabled: submitting || !prompt.trim(),
            }, submitting ? t('submitting') : submitLabel),
          ),
        );
      }

      return h('form', { className: 'gia-composer-dock', onSubmit: onSubmit },
        attachControls,
        h('div', { className: 'gia-composer-box' },
          h('textarea', {
            ref: composerRef,
            value: prompt,
            disabled: submitting,
            placeholder,
            onCompositionStart: () => { composing.current = true; },
            onCompositionEnd: () => {
              composing.current = false;
              lastCompEnd.current = Date.now();
            },
            onKeyDown: handleKeyDown,
            onChange: (e) => {
              onChangePrompt(e.target.value);
              const el = composerRef?.current;
              if (el) {
                el.style.height = 'auto';
                el.style.height = `${Math.min(el.scrollHeight, 130)}px`;
              }
            },
          }),
          h('button', {
            type: 'submit',
            className: 'gia-btn gia-btn-primary',
            disabled: submitting || !prompt.trim(),
          }, submitting ? t('submitting') : submitLabel),
        ),
      );
    }

    function ConfirmCard({
      issue,
      workspaces,
      wsId,
      onChangeWsId,
      expectItems,
      onChangeExpectItems,
      controlBusy,
      lang,
      t,
      onAnalyzeArtifacts,
      onConfirm,
    }) {
      const defaultType = issue.artifactSpec?.type || 'other';
      return h('div', { key: 'confirm-card', className: 'gia-section-high', 'data-confirm': true },
        h('div', { className: 'gia-section-head' },
          h('strong', null, t('confirmTitle')),
          h('span', { className: 'gia-tag' }, t(issue.status)),
        ),
        h('div', { style: { fontSize: '.82rem', color: 'var(--dsw-alias-label-secondary)' } }, t('confirmHint')),
        h('div', { className: 'gia-row' },
          h('label', { htmlFor: `${panelId}-confirm-ws`, className: 'gia-field-label', style: { margin: 0, flex: '0 0 auto' } }, t('confirmWorkspace')),
          h('select', {
            id: `${panelId}-confirm-ws`,
            className: 'gia-select',
            style: { flex: '1 1 240px' },
            value: wsId,
            disabled: controlBusy,
            onChange: (e) => onChangeWsId(e.target.value),
          },
            h('option', { value: '' }, t('defaultWorkspace')),
            workspaces.map((w) => h('option', { key: w.id, value: w.id }, `${w.title} (${w.path})`)),
          ),
        ),
        h('div', null,
          h('div', { className: 'gia-row', style: { justifyContent: 'space-between', marginBottom: '4px' } },
            h('strong', { style: { fontSize: '.8rem' } }, t('expectItemsTitle')),
            h('button', {
              type: 'button',
              className: 'gia-btn gia-btn-sm',
              disabled: controlBusy,
              onClick: () => onChangeExpectItems((prev) => [...prev, { name: '', type: defaultType, description: '' }]),
            }, t('addItem')),
          ),
          expectItems.length === 0
            ? h('span', { style: { fontSize: '.8rem', color: 'var(--dsw-alias-label-secondary)' } }, t('noExpectItems'))
            : h('div', { style: { display: 'grid', gap: '6px' } },
                expectItems.map((item, idx) =>
                  h('div', {
                    key: idx,
                    style: {
                      display: 'grid', gap: '4px', padding: '7px 8px', borderRadius: '8px',
                      background: 'var(--dsw-alias-bg-base)', border: '1px solid var(--dsw-alias-border-l1)',
                    },
                  },
                    h('div', { className: 'gia-row' },
                      h('input', {
                        className: 'gia-input',
                        style: { flex: '1 1 200px' },
                        value: item.name,
                        placeholder: t('itemNamePlaceholder'),
                        disabled: controlBusy,
                        onChange: (e) => onChangeExpectItems((prev) => prev.map((it, i) => (i === idx ? { ...it, name: e.target.value } : it))),
                      }),
                      h('select', {
                        className: 'gia-select',
                        style: { flex: '0 1 150px' },
                        value: item.type,
                        disabled: controlBusy,
                        onChange: (e) => onChangeExpectItems((prev) => prev.map((it, i) => (i === idx ? { ...it, type: e.target.value } : it))),
                      }, ARTIFACT_TYPE_OPTIONS.map((opt) =>
                        h('option', { key: opt.value, value: opt.value }, lang.startsWith('zh') ? opt.labelZh : opt.labelEn),
                      )),
                      h('button', {
                        type: 'button',
                        className: 'gia-btn gia-btn-sm',
                        disabled: controlBusy,
                        'aria-label': t('attachClear'),
                        onClick: () => onChangeExpectItems((prev) => prev.filter((_, i) => i !== idx)),
                      }, '×'),
                    ),
                    h('input', {
                      className: 'gia-input',
                      value: item.description,
                      placeholder: t('itemDescPlaceholder'),
                      disabled: controlBusy,
                      onChange: (e) => onChangeExpectItems((prev) => prev.map((it, i) => (i === idx ? { ...it, description: e.target.value } : it))),
                    }),
                  ),
                ),
              ),
        ),
        h('div', { className: 'gia-row', style: { justifyContent: 'flex-end' } },
          h('button', {
            type: 'button',
            className: 'gia-btn',
            disabled: controlBusy,
            onClick: onAnalyzeArtifacts,
          }, t('analyzeArtifacts')),
          h('button', {
            type: 'button',
            className: 'gia-btn gia-btn-primary',
            disabled: controlBusy,
            onClick: onConfirm,
          }, controlBusy ? t('confirming') : t('confirmRun')),
        ),
      );
    }

    function DeliverablesSection({ sec, secTitle, issue, deliverables, previewingPath, lang, t, onPreview }) {
      const highClass = sec.priority === 'low' ? 'gia-low-section' : 'gia-section-high';
      return h('div', { key: sec.id, className: highClass },
        h('div', { className: 'gia-section-head' },
          h('strong', null, `${secTitle} (${deliverables.length})`),
          issue.artifactSpec && h('div', { className: 'gia-spec-line' },
            h('span', null, `${t('expectedSpecPrefix')}:`),
            h('span', { className: 'gia-tag' }, artifactLabel(issue.artifactSpec.type, lang)),
            h('span', null, issue.artifactSpec.description),
          ),
        ),
        deliverables.length > 0
          ? h('ul', { className: 'gia-deliv-list' },
              deliverables.map((file, idx) =>
                h('li', { key: `${file.path}:${idx}`, className: 'gia-deliv-item' },
                  h('div', { className: 'gia-deliv-meta' },
                    h('div', { className: 'gia-row' },
                      h('span', { className: 'gia-deliv-name' }, basenameOf(file.path)),
                      h('span', { className: 'gia-tag' }, artifactLabel(file.fileType || 'other', lang)),
                      h('span', { className: 'gia-tag' },
                        file.source === 'presented' ? t('sourcePresented') : file.source === 'tool' ? t('sourceTool') : t('sourceReferenced'),
                      ),
                      file.matched && h('span', {
                        className: 'gia-tag',
                        style: { color: 'var(--dsw-alias-state-success-primary)', borderColor: 'var(--dsw-alias-state-success-primary)' },
                      },
                        file.matched === 'name'
                          ? t('matchedName')
                          : file.matched === 'ai'
                            ? t('matchedAi')
                            : file.matched === 'type' ? t('matchedType') : t('matchedPresented'),
                      ),
                    ),
                    h('span', { className: 'gia-deliv-path', title: file.path }, file.path),
                  ),
                  issue.sessionId && h('button', {
                    type: 'button',
                    className: 'gia-btn gia-btn-primary gia-btn-sm',
                    disabled: previewingPath === file.path,
                    onClick: () => onPreview(issue, file),
                  }, previewingPath === file.path ? t('previewing') : t('previewInDsh')),
                ),
              ),
            )
          : h('span', { style: { fontSize: '.82rem', color: 'var(--dsw-alias-label-secondary)' } }, t('deliverablesEmpty')),
        issue.finalValidation && h('div', {
          className: 'gia-row',
          style: {
            fontSize: '.8rem',
            color: issue.finalValidation.passed
              ? 'var(--dsw-alias-state-success-primary)'
              : 'var(--dsw-alias-state-error-primary)',
          },
          title: issue.finalValidation.report,
        },
          h('strong', null, issue.finalValidation.passed ? `✓ ${t('finalCheckPass')}` : `✗ ${t('finalCheckFail')}`),
          h('span', null, issue.finalValidation.report),
        ),
      );
    }

    function NewProposalModal({ open, onClose, titleRef, error, submitting, t, composerProps }) {
      useEffect(() => {
        if (!open) return;
        titleRef.current?.focus();
        const onKey = (e) => {
          if (e.key === 'Escape' && !submitting) onClose();
        };
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
      }, [open, submitting, onClose, titleRef]);

      if (!open) return null;
      return h('div', {
        className: 'gia-modal-backdrop',
        onMouseDown: (e) => { if (e.target === e.currentTarget && !submitting) onClose(); },
      },
        h('div', {
          className: 'gia-modal',
          role: 'dialog',
          'aria-modal': 'true',
          'aria-labelledby': `${panelId}-newproposal-title`,
        },
          h('div', { className: 'gia-queue-head' },
            h('h2', { id: `${panelId}-newproposal-title`, ref: titleRef, tabIndex: -1 }, t('newProposalTitle')),
            h('button', {
              type: 'button',
              className: 'gia-btn gia-btn-sm',
              disabled: submitting,
              onClick: onClose,
            }, t('cancel')),
          ),
          error && h('p', { className: 'gia-error', role: 'alert' }, error),
          h(ComposerFields, {
            ...composerProps,
            variant: 'modal',
            onCancelModal: onClose,
            submitLabel: t('submitAndTriage'),
          }),
        ),
      );
    }

    function SettingsModal({
      open,
      onClose,
      titleRef,
      modalError,
      rootDraft,
      onChangeRootDraft,
      onPickDirectory,
      onResetDefaultDir,
      providerDraft,
      modelDraft,
      onChangeModelSelect,
      defaultModel,
      modelCatalog,
      catalogHasDraft,
      manualModel,
      onToggleManualModel,
      onChangeProviderDraft,
      onChangeModelDraft,
      savingSettings,
      onSave,
      t,
    }) {
      useEffect(() => {
        if (!open) return;
        titleRef.current?.focus();
        const onKey = (e) => {
          if (e.key === 'Escape' && !savingSettings) onClose();
        };
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
      }, [open, savingSettings, onClose, titleRef]);

      if (!open) return null;
      return h('div', {
        className: 'gia-modal-backdrop',
        onMouseDown: (e) => { if (e.target === e.currentTarget && !savingSettings) onClose(); },
      },
        h('div', {
          className: 'gia-modal',
          role: 'dialog',
          'aria-modal': 'true',
          'aria-labelledby': `${panelId}-modal-title`,
        },
          h('div', { className: 'gia-queue-head' },
            h('h2', { id: `${panelId}-modal-title`, ref: titleRef, tabIndex: -1 }, t('settingsTitle')),
            h('button', { type: 'button', className: 'gia-btn gia-btn-sm', disabled: savingSettings, onClick: onClose }, t('cancel')),
          ),
          modalError && h('p', { className: 'gia-error', role: 'alert' }, modalError),
          h('div', null,
            h('label', { htmlFor: `${panelId}-root`, className: 'gia-field-label' }, t('dataRoot')),
            h('div', { className: 'gia-row' },
              h('input', {
                id: `${panelId}-root`,
                className: 'gia-input',
                style: { flex: '1 1 240px' },
                value: rootDraft,
                disabled: savingSettings,
                onChange: (e) => onChangeRootDraft(e.target.value),
              }),
              h('button', { type: 'button', className: 'gia-btn', disabled: savingSettings, onClick: onPickDirectory }, t('pickDir')),
              h('button', { type: 'button', className: 'gia-btn', disabled: savingSettings, onClick: onResetDefaultDir }, t('resetDefaultDir')),
            ),
          ),
          h('div', null,
            h('label', { htmlFor: `${panelId}-model-select`, className: 'gia-field-label' }, t('modelSettings')),
            h('div', { className: 'gia-row' },
              h('select', {
                id: `${panelId}-model-select`,
                className: 'gia-select',
                style: { flex: '1 1 240px' },
                disabled: savingSettings,
                value: providerDraft && modelDraft ? `${providerDraft}::${modelDraft}` : '',
                onChange: onChangeModelSelect,
              },
                h('option', { value: '' }, defaultModel ? `${t('useDefaultModel')} (${defaultModel.provider}/${defaultModel.model})` : t('useDefaultModel')),
                !catalogHasDraft && providerDraft && modelDraft && h('option', { value: `${providerDraft}::${modelDraft}` }, `${providerDraft} / ${modelDraft}`),
                modelCatalog.map((p) =>
                  h('optgroup', { key: p.providerId, label: p.providerName },
                    p.models.map((m) =>
                      h('option', { key: `${p.providerId}::${m.id}`, value: `${p.providerId}::${m.id}` }, `${p.providerName} / ${m.name}`),
                    ),
                  ),
                ),
              ),
              h('button', {
                type: 'button',
                className: 'gia-btn gia-btn-sm',
                disabled: savingSettings,
                onClick: onToggleManualModel,
              }, t('manualModelToggle')),
            ),
            manualModel && h('div', { className: 'gia-two-col', style: { marginTop: '8px' } },
              h('input', {
                className: 'gia-input',
                disabled: savingSettings,
                placeholder: t('providerLabel'),
                value: providerDraft,
                onChange: (e) => onChangeProviderDraft(e.target.value),
              }),
              h('input', {
                className: 'gia-input',
                disabled: savingSettings,
                placeholder: t('modelIdLabel'),
                value: modelDraft,
                onChange: (e) => onChangeModelDraft(e.target.value),
              }),
            ),
          ),
          h('div', { className: 'gia-row', style: { justifyContent: 'flex-end' } },
            h('button', { type: 'button', className: 'gia-btn', disabled: savingSettings, onClick: onClose }, t('cancel')),
            h('button', { type: 'button', className: 'gia-btn gia-btn-primary', disabled: savingSettings, onClick: onSave }, savingSettings ? t('savingSettings') : t('saveSettings')),
          ),
        ),
      );
    }

    function Page({ ctx }) {
      useSyncExternalStore((fn) => ctx.locale.subscribe(fn), () => ctx.locale.getSnapshot(), () => ctx.locale.getSnapshot());
      const t = ctx.locale.bind(panelId);
      const lang = ctx.locale.getLocale().active || 'zh';

      const [issues, setIssues] = useState([]);
      const [workspaces, setWorkspaces] = useState([]);
      const [dataRoot, setDataRoot] = useState('');
      const [customModel, setCustomModel] = useState({ provider: '', model: '' });
      const [defaultModel, setDefaultModel] = useState(null);
      const [activeModel, setActiveModel] = useState(null);
      const [modelCatalog, setModelCatalog] = useState([]);
      const [uiSchema, setUiSchema] = useState(FALLBACK_UI_SCHEMA);
      const [uiSchemaError, setUiSchemaError] = useState(null);

      const [filter, setFilter] = useState('all');
      const [searchQuery, setSearchQuery] = useState('');
      const [selectedId, setSelectedId] = useState('');
      const [checkedIds, setCheckedIds] = useState(() => new Set());
      const [autoAdvance, setAutoAdvance] = useState(true);

      const [wsId, setWsId] = useState('');
      const [expectItems, setExpectItems] = useState([]);
      const [summaryMode, setSummaryMode] = useState('preview');

      const [draftType, setDraftType] = useState('word');
      const [draftDesc, setDraftDesc] = useState('');
      const [attachPanelOpen, setAttachPanelOpen] = useState(false);
      const [attachKind, setAttachKind] = useState('artifact');
      const [inputPaths, setInputPaths] = useState('');
      const [attachedCards, setAttachedCards] = useState(() => {
        const parsed = readStoredJson(DRAFT_CARDS_KEY, []);
        return Array.isArray(parsed) ? parsed.filter((c) => c && typeof c.kind === 'string') : [];
      });
      const [prompt, setPrompt] = useState(() => readStoredString(DRAFT_PROMPT_KEY, ''));

      const [controlBusy, setControlBusy] = useState(false);
      const [batchBusy, setBatchBusy] = useState(false);
      const [syncing, setSyncing] = useState(false);
      const [previewingPath, setPreviewingPath] = useState('');
      const [menuOpen, setMenuOpen] = useState(false);
      const [submitting, setSubmitting] = useState(false);
      const [error, setError] = useState(() => persistentNotice);

      const [showNewProposal, setShowNewProposal] = useState(false);
      const [showSettings, setShowSettings] = useState(false);
      const [savingSettings, setSavingSettings] = useState(false);
      const [modalError, setModalError] = useState('');
      const [rootDraft, setRootDraft] = useState('');
      const [providerDraft, setProviderDraft] = useState('');
      const [modelDraft, setModelDraft] = useState('');
      const [manualModel, setManualModel] = useState(false);

      const controlDirty = useRef(false);
      const menuRef = useRef(null);
      const previewToken = useRef(0);
      const composerRef = useRef(null);
      const modalComposerRef = useRef(null);
      const newProposalTitleRef = useRef(null);
      const settingsTitleRef = useRef(null);
      const newProposalBtnRef = useRef(null);
      const configBtnRef = useRef(null);
      const filterInitialized = useRef(false);

      useEffect(() => {
        writeStoredJson(DRAFT_CARDS_KEY, attachedCards);
      }, [attachedCards]);

      useEffect(() => {
        writeStoredString(DRAFT_PROMPT_KEY, prompt);
      }, [prompt]);

      function publishError(msg) {
        persistentNotice = msg || '';
        setError(msg || '');
      }

      async function load(signal) {
        try {
          const data = await apiRequest(null, signal);
          const nextIssues = data.issues || [];
          setIssues(nextIssues);
          setWorkspaces(data.workspaces || []);
          setDataRoot(data.dataRoot || '');
          setCustomModel({ provider: data.provider || '', model: data.model || '' });
          setDefaultModel(data.defaultModel || null);
          setActiveModel(data.activeModel || null);
          setModelCatalog(Array.isArray(data.modelCatalog) ? data.modelCatalog : []);
          if (data.uiSchema) {
            const merged = mergeSchema(FALLBACK_UI_SCHEMA, data.uiSchema);
            setUiSchema(merged);
            if (!filterInitialized.current && merged.leftColumn?.queueCard?.defaultFilter) {
              filterInitialized.current = true;
              setFilter(merged.leftColumn.queueCard.defaultFilter);
            }
          }
          setUiSchemaError(data.uiSchemaError || null);
          setCheckedIds((prev) => {
            if (prev.size === 0) return prev;
            const validPending = new Set(
              nextIssues.filter((i) => isPendingStatus(i.status)).map((i) => i.id),
            );
            const pruned = new Set([...prev].filter((id) => validPending.has(id)));
            return pruned.size === prev.size ? prev : pruned;
          });
          if (!persistentNotice) setError('');
        } catch (err) {
          if (err?.name !== 'AbortError') setError(err?.message || String(err));
        }
      }

      useEffect(() => {
        const ac = new AbortController();
        void load(ac.signal);
        const timer = setInterval(() => {
          void load(ac.signal);
        }, POLL_INTERVAL_MS);
        return () => {
          clearInterval(timer);
          ac.abort();
        };
      }, []);

      useEffect(() => {
        if (!menuOpen) return;
        const onDocClick = (e) => {
          if (menuRef.current && !menuRef.current.contains(e.target)) setMenuOpen(false);
        };
        document.addEventListener('mousedown', onDocClick);
        return () => document.removeEventListener('mousedown', onDocClick);
      }, [menuOpen]);

      const sortedIssues = useMemo(() => sortIssuesForQueue(issues), [issues]);

      const matchesStage = (item, key) => {
        if (key === 'all') return true;
        if (key === 'pending_human') return isPendingStatus(item.status);
        if (key === 'running') return isActiveStatus(item.status);
        return item.status === key;
      };

      const visibleIssues = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        return sortedIssues.filter((item) => {
          if (!matchesStage(item, filter)) return false;
          if (!q) return true;
          return (
            String(item.title || '').toLowerCase().includes(q)
            || String(item.selectedWorkspace?.title || '').toLowerCase().includes(q)
            || String(item.prompt || '').toLowerCase().includes(q)
          );
        });
      }, [sortedIssues, filter, searchQuery]);

      const selectedIssue = useMemo(() => {
        return sortedIssues.find((i) => i.id === selectedId) || visibleIssues[0] || sortedIssues[0] || null;
      }, [sortedIssues, visibleIssues, selectedId]);

      useEffect(() => {
        if (!selectedId && selectedIssue?.id) {
          setSelectedId(selectedIssue.id);
        }
      }, [selectedId, selectedIssue?.id]);

      const selectedItemsKey = JSON.stringify(selectedIssue?.artifactSpec?.items || []);

      useEffect(() => {
        controlDirty.current = false;
        if (!selectedIssue) {
          setWsId('');
          setExpectItems([]);
          return;
        }
        setWsId(selectedIssue.selectedWorkspace?.id ?? (selectedIssue.candidates?.[0]?.workspaceId || ''));
        setExpectItems(selectedIssue.artifactSpec?.items?.length
          ? selectedIssue.artifactSpec.items.map((it) => ({
              name: it.name || '',
              type: it.type || 'other',
              description: it.description || '',
            }))
          : []);
      }, [selectedIssue?.id]);

      useEffect(() => {
        if (!selectedIssue || controlDirty.current) return;
        setWsId(selectedIssue.selectedWorkspace?.id ?? (selectedIssue.candidates?.[0]?.workspaceId || ''));
        setExpectItems(selectedIssue.artifactSpec?.items?.length
          ? selectedIssue.artifactSpec.items.map((it) => ({
              name: it.name || '',
              type: it.type || 'other',
              description: it.description || '',
            }))
          : []);
      }, [selectedIssue?.status, selectedIssue?.selectedWorkspace?.id, selectedIssue?.artifactSpec?.type, selectedIssue?.artifactSpec?.description, selectedItemsKey]);

      const visiblePendingList = useMemo(
        () => visibleIssues.filter((i) => isPendingStatus(i.status)),
        [visibleIssues],
      );

      const allPendingList = useMemo(
        () => sortedIssues.filter((i) => isPendingStatus(i.status)),
        [sortedIssues],
      );

      const headerCfg = uiSchema.header;
      const layoutCfg = uiSchema.layout;
      const queueCfg = uiSchema.leftColumn.queueCard;
      const controlCfg = uiSchema.leftColumn.controlCard;
      const rightCfg = uiSchema.rightColumn;
      const composerCfg = rightCfg.composerDock;

      const displayedModelText = customModel.provider && customModel.model
        ? `${customModel.provider}/${customModel.model}`
        : activeModel
          ? `${activeModel.provider}/${activeModel.model}`
          : defaultModel
            ? `${defaultModel.provider}/${defaultModel.model}`
            : t('noModel');

      function openNewProposalModal() {
        publishError('');
        setAttachPanelOpen(false);
        setShowNewProposal(true);
      }

      function closeNewProposalModal() {
        setShowNewProposal(false);
        newProposalBtnRef.current?.focus();
      }

      function openSettingsModal() {
        setModalError('');
        setRootDraft(dataRoot || 'C:\\.global_agent_proxy');
        setProviderDraft(customModel.provider || '');
        setModelDraft(customModel.model || '');
        const inCatalog = Boolean(
          customModel.provider && customModel.model && modelCatalog.some(
            (p) => p.providerId === customModel.provider && p.models.some((m) => m.id === customModel.model),
          ),
        );
        setManualModel(Boolean(customModel.provider && customModel.model && !inCatalog));
        setShowSettings(true);
      }

      function closeSettingsModal() {
        setShowSettings(false);
        configBtnRef.current?.focus();
      }

      async function handleSaveSettings() {
        setModalError('');
        setSavingSettings(true);
        try {
          const res = await apiRequest({ action: 'configure', dataRoot: rootDraft, model: modelDraft, provider: providerDraft });
          setDataRoot(res.dataRoot);
          setCustomModel({ provider: res.provider || '', model: res.model || '' });
          closeSettingsModal();
          await load();
        } catch (err) {
          setModalError(err?.message || String(err));
        } finally {
          setSavingSettings(false);
        }
      }

      async function handlePickDirectory() {
        setModalError('');
        try {
          const picked = await ctx.uiWorkspace.pickDirectory();
          if (picked) setRootDraft(picked);
        } catch (err) {
          setModalError(err?.message || String(err));
        }
      }

      function addAttachCard() {
        if (attachKind === 'artifact') {
          setAttachedCards((prev) => [...prev, { kind: 'artifact', type: draftType, description: draftDesc.trim(), name: '' }]);
          setDraftDesc('');
        } else {
          const names = inputPaths.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
          if (names.length === 0) return;
          setAttachedCards((prev) => [
            ...prev,
            ...names.map((name) => ({ kind: 'input', type: classifyFileName(name), description: '', name })),
          ]);
          setInputPaths('');
        }
        setAttachPanelOpen(false);
      }

      async function handleSubmitPrompt(e) {
        e?.preventDefault();
        const text = prompt.trim();
        if (!text || submitting) return;
        setSubmitting(true);
        publishError('');
        try {
          const artifactCards = attachedCards.filter((c) => c.kind === 'artifact');
          const inputCards = attachedCards.filter((c) => c.kind === 'input');
          const preSpec = artifactCards.length > 0
            ? {
                type: artifactCards[0].type,
                ...(artifactCards[0].description ? { description: artifactCards[0].description } : {}),
                items: artifactCards.map((c) => ({
                  ...(c.name ? { name: c.name } : {}),
                  type: c.type,
                  ...(c.description ? { description: c.description } : {}),
                })),
                source: 'human',
              }
            : undefined;
          const inputNames = inputCards.map((c) => c.name || c.description).filter(Boolean);
          const res = await apiRequest({
            action: 'submit',
            prompt: text,
            ...(preSpec ? { artifactSpec: preSpec } : {}),
            ...(inputNames.length ? { inputFilePaths: inputNames.join('\n') } : {}),
          });
          setPrompt('');
          setDraftDesc('');
          setInputPaths('');
          setAttachedCards([]);
          setAttachPanelOpen(false);
          setShowNewProposal(false);
          if (composerRef.current) composerRef.current.style.height = 'auto';
          if (res.issue?.id) setSelectedId(res.issue.id);
          await load();
        } catch (err) {
          publishError(err?.message || String(err));
        } finally {
          setSubmitting(false);
        }
      }

      function buildConfirmedSpec(issue) {
        if (!issue) return undefined;
        const baseSpec = issue.artifactSpec;
        if (expectItems.length > 0) {
          return {
            type: baseSpec?.type || expectItems[0]?.type || 'other',
            ...(baseSpec?.description ? { description: baseSpec.description } : {}),
            items: expectItems,
            source: 'human',
          };
        }
        if (baseSpec?.items?.length) {
          return {
            type: baseSpec.type || 'other',
            ...(baseSpec.description ? { description: baseSpec.description } : {}),
            items: [],
            source: 'human',
          };
        }
        return undefined;
      }

      async function handlePrimaryConfirmOrRedispatch() {
        if (!selectedIssue || controlBusy) return;
        if (isActiveStatus(selectedIssue.status)) return;
        const canConfirm = isPendingStatus(selectedIssue.status);

        setControlBusy(true);
        publishError('');
        const nextSpec = buildConfirmedSpec(selectedIssue);
        try {
          if (canConfirm) {
            setSelectedId(selectedIssue.id);
            await apiRequest({
              action: 'confirm',
              id: selectedIssue.id,
              workspaceId: wsId,
              note: '',
              ...(nextSpec ? { artifactSpec: nextSpec } : {}),
            });
            controlDirty.current = false;
            if (autoAdvance) {
              const curIdx = allPendingList.findIndex((i) => i.id === selectedIssue.id);
              const remaining = allPendingList.filter((i) => i.id !== selectedIssue.id);
              if (remaining.length > 0) {
                const nextItem = remaining[curIdx >= 0 ? curIdx % remaining.length : 0];
                if (nextItem) setSelectedId(nextItem.id);
              }
            }
          } else {
            await apiRequest({
              action: 'retry_dispatch',
              id: selectedIssue.id,
              workspaceId: wsId,
              note: '',
              ...(nextSpec ? { artifactSpec: nextSpec } : {}),
            });
            controlDirty.current = false;
          }
          await load();
        } catch (err) {
          publishError(err?.message || String(err));
        } finally {
          setControlBusy(false);
        }
      }

      async function handleBatchConfirm() {
        const targets = allPendingList.filter((i) => checkedIds.has(i.id));
        if (!targets.length || batchBusy) return;
        setBatchBusy(true);
        publishError('');
        try {
          const items = targets.map((item) => {
            if (selectedIssue && item.id === selectedIssue.id && controlDirty.current) {
              const nextSpec = buildConfirmedSpec(item);
              return {
                id: item.id,
                workspaceId: wsId,
                note: '',
                ...(nextSpec ? { artifactSpec: nextSpec } : {}),
              };
            }
            return {
              id: item.id,
              workspaceId: item.selectedWorkspace?.id || item.candidates?.[0]?.workspaceId || '',
              note: '',
            };
          });
          const res = await apiRequest({ action: 'confirm_batch', items });
          const failed = (res.results || []).filter((r) => !r.ok);
          if (failed.length) {
            publishError(failed.map((f) => `${f.id}: ${f.error}`).join('；'));
          }
          setCheckedIds(new Set());
          controlDirty.current = false;
          await load();
        } catch (err) {
          publishError(err?.message || String(err));
        } finally {
          setBatchBusy(false);
        }
      }

      async function handleDropdownAction(actionName) {
        if (!selectedIssue || controlBusy) return;
        setMenuOpen(false);
        setControlBusy(true);
        publishError('');
        try {
          if (actionName === 'retry_triage' || actionName === 'analyze_artifacts') {
            controlDirty.current = false;
            await apiRequest({ action: actionName, id: selectedIssue.id });
          } else if (actionName === 'retry_dispatch') {
            const nextSpec = buildConfirmedSpec(selectedIssue);
            await apiRequest({
              action: 'retry_dispatch',
              id: selectedIssue.id,
              workspaceId: wsId,
              note: '',
              ...(nextSpec ? { artifactSpec: nextSpec } : {}),
            });
            controlDirty.current = false;
          }
          await load();
        } catch (err) {
          publishError(err?.message || String(err));
        } finally {
          setControlBusy(false);
        }
      }

      async function handleSyncSelected() {
        if (!selectedIssue || syncing) return;
        setSyncing(true);
        publishError('');
        try {
          await apiRequest({ action: 'sync', id: selectedIssue.id });
          await load();
        } catch (err) {
          publishError(err?.message || String(err));
        } finally {
          setSyncing(false);
        }
      }

      async function handlePreviewDeliverable(issue, file) {
        const sidebarRight = ctx.get?.('sidebarRight') ?? ctx.sidebarRight;
        if (!sidebarRight) {
          publishError(t('previewUnavailable'));
          return;
        }
        setPreviewingPath(file.path);
        publishError('');
        const token = ++previewToken.current;
        try {
          const address = buildSessionFileAddress(issue.sessionId, issue.selectedWorkspace?.path || '', file.path);
          ctx.uiWorkspace.openSession(issue.sessionId);

          const deadline = Date.now() + PREVIEW_WAIT_MS;
          while (Date.now() < deadline) {
            if (previewToken.current !== token) return;
            if (sidebarRight.mounted?.getSnapshot?.() === issue.sessionId) {
              try {
                sidebarRight.openResource(address);
                return;
              } catch (err) {
                if (!/no session surface is mounted/i.test(err?.message || '')) {
                  throw err;
                }
              }
            }
            await new Promise((resolve) => setTimeout(resolve, 60));
          }
          throw new Error(t('previewTimeout'));
        } catch (err) {
          publishError(err?.message || String(err));
          const layout = ctx.get?.('layout') ?? ctx.layout;
          layout?.selectPanel?.(panelId);
        } finally {
          setPreviewingPath('');
        }
      }

      const selectedIsRunning = Boolean(selectedIssue && isActiveStatus(selectedIssue.status));
      const selectedCanConfirm = Boolean(selectedIssue && isPendingStatus(selectedIssue.status));
      const steps = stepStatesOf(selectedIssue);
      const stepDefs = rightCfg.detailHeader.steps;
      const sections = rightCfg.detailSections;
      const tabs = queueCfg.tabs;
      const deliverables = Array.isArray(selectedIssue?.deliverables) ? selectedIssue.deliverables : [];

      const catalogHasDraft = Boolean(
        providerDraft && modelDraft && modelCatalog.some((p) => p.providerId === providerDraft && p.models.some((m) => m.id === modelDraft)),
      );

      const visibleCheckedCount = visiblePendingList.filter((i) => checkedIds.has(i.id)).length;
      const allVisibleChecked = visiblePendingList.length > 0 && visibleCheckedCount === visiblePendingList.length;

      function renderDetailSection(sec) {
        if (!selectedIssue) return null;
        const secTitle = pickLabel(sec.title, sec.titleEn, lang);

        if (sec.id === 'deliverables') {
          return h(DeliverablesSection, {
            key: sec.id,
            sec,
            secTitle,
            issue: selectedIssue,
            deliverables,
            previewingPath,
            lang,
            t,
            onPreview: (issue, file) => void handlePreviewDeliverable(issue, file),
          });
        }

        if (sec.id === 'summary') {
          const isSource = summaryMode === 'source';
          return h('div', { key: sec.id, style: { display: 'grid', gap: '6px' } },
            h('div', { className: 'gia-row', style: { justifyContent: 'space-between' } },
              h('strong', { style: { fontSize: '.86rem', color: 'var(--dsw-alias-label-secondary)' } }, secTitle),
              selectedIssue.summary && h('div', { className: 'gia-md-toggle' },
                h('button', {
                  type: 'button',
                  className: 'gia-btn gia-btn-sm',
                  'aria-pressed': !isSource,
                  onClick: () => setSummaryMode('preview'),
                }, t('mdPreview')),
                h('button', {
                  type: 'button',
                  className: 'gia-btn gia-btn-sm',
                  'aria-pressed': isSource,
                  onClick: () => setSummaryMode('source'),
                }, t('mdSource')),
              ),
            ),
            selectedIssue.error && h('p', { className: 'gia-error' }, selectedIssue.error),
            selectedIssue.summary
              ? (isSource
                  ? h('pre', { className: 'gia-md-src' }, selectedIssue.summary)
                  : h('div', {
                      className: 'gia-md gia-summary-prose',
                      // Summary is plugin-generated markdown rendered through our HTML-escaping renderer.
                      dangerouslySetInnerHTML: { __html: renderMarkdown(selectedIssue.summary) },
                    }))
              : h('div', { style: { fontSize: '.85rem', color: 'var(--dsw-alias-label-secondary)' } }, t('summaryEmpty')),
          );
        }

        if (sec.id === 'routingEvidence') {
          const openByDefault = Array.isArray(sec.defaultOpenWhen)
            ? sec.defaultOpenWhen.includes(selectedIssue.status)
            : Boolean(sec.defaultOpen);
          return h('details', { key: `${sec.id}:${selectedIssue.id}:${selectedIssue.status}`, className: 'gia-low-section', open: openByDefault },
            h('summary', null, `${secTitle}${selectedIssue.selectedWorkspace ? ` · ${selectedIssue.selectedWorkspace.title}` : ''}`),
            h('pre', { className: 'gia-yaml' }, h('code', null, selectedIssue.decisionReason || '—')),
            selectedIssue.uncertaintyQuestion && h('p', { style: { margin: '6px 0 0', color: 'var(--dsw-alias-state-warn-primary)' } },
              selectedIssue.uncertaintyQuestion,
            ),
          );
        }

        if (sec.id === 'auditAndFiles') {
          return h('details', { key: `${sec.id}:${selectedIssue.id}`, className: 'gia-low-section', open: Boolean(sec.defaultOpen) },
            h('summary', null, `${secTitle} (${selectedIssue.steps?.length || 0})`),
            h('div', { style: { display: 'grid', gap: '8px', marginTop: '8px' } },
              h('div', null,
                h('strong', null, `${t('promptLabel')}：`),
                h('span', null, selectedIssue.prompt),
              ),
              h('ul', { style: { margin: 0, paddingLeft: '18px' } },
                (selectedIssue.steps || []).map((st, idx) =>
                  h('li', { key: idx }, `[${new Date(st.time).toLocaleTimeString()}] ${st.action}：${st.detail}`),
                ),
              ),
              selectedIssue.files && h('div', { style: { fontSize: '.76rem' } },
                selectedIssue.files.projectDir && h('div', null, `${t('projectDirLabel')}: ${selectedIssue.files.projectDir}`),
                h('div', null, `issue: ${selectedIssue.files.issueJsonPath}`),
                h('div', null, `notes: ${selectedIssue.files.noteMdPath}`),
                h('div', null, `docs: ${selectedIssue.files.docMdPath}`),
              ),
            ),
          );
        }

        return null;
      }

      const sharedComposerProps = {
        attachedCards,
        onRemoveCard: (idx) => setAttachedCards((prev) => prev.filter((_, i) => i !== idx)),
        attachPanelOpen,
        onToggleAttachPanel: () => setAttachPanelOpen((v) => !v),
        attachKind,
        onChangeAttachKind: setAttachKind,
        draftType,
        onChangeDraftType: setDraftType,
        draftDesc,
        onChangeDraftDesc: setDraftDesc,
        inputPaths,
        onChangeInputPaths: setInputPaths,
        onAddAttachCard: addAttachCard,
        prompt,
        onChangePrompt: setPrompt,
        placeholder: pickLabel(composerCfg.placeholder, composerCfg.placeholderEn, lang),
        submitting,
        lang,
        t,
        onSubmit: handleSubmitPrompt,
      };

      const hasNotice = Boolean(error || uiSchemaError);

      return h('main', {
        className: 'gia-shell',
        style: {
          '--gia-left-width': layoutCfg.leftWidth || '360px',
          '--gia-gap': layoutCfg.gap || '16px',
        },
      },
        h('style', null, css),
        h('header', { className: 'gia-topbar' },
          h('div', { className: 'gia-brand' },
            h('span', { className: 'gia-brand-icon' }, h(Icon, { size: 16 })),
            h('h1', null, pickLabel(headerCfg.title, headerCfg.titleEn, lang)),
          ),
          h('div', { className: 'gia-top-right' },
            h('span', { className: 'gia-model-dot' },
              `${pickLabel(headerCfg.modelPrefix, headerCfg.modelPrefixEn, lang)} · ${displayedModelText}`,
            ),
            h('button', {
              ref: newProposalBtnRef,
              type: 'button',
              className: 'gia-btn gia-btn-primary',
              disabled: submitting,
              onClick: openNewProposalModal,
            }, t('newProposalButton')),
            h('button', {
              ref: configBtnRef,
              type: 'button',
              className: 'gia-btn',
              onClick: openSettingsModal,
            }, pickLabel(headerCfg.configButton, headerCfg.configButtonEn, lang)),
          ),
        ),
        h('div', { className: 'gia-notice-bar', 'data-visible': hasNotice || undefined },
          uiSchemaError && h('p', { className: 'gia-warn-bar', role: 'status' }, `${t('schemaWarn')}${uiSchemaError}`),
          error && h('p', { className: 'gia-error', role: 'alert' }, error),
        ),
        h('div', { className: 'gia-workbench' },
          h('aside', { className: 'gia-left-col' },
            h('section', { className: 'gia-card-surface gia-queue-card' },
              h('div', { className: 'gia-pills', role: 'tablist' },
                tabs.map((tab) => {
                  const count = issues.filter((item) => matchesStage(item, tab.key)).length;
                  return h('button', {
                    key: tab.key,
                    type: 'button',
                    role: 'tab',
                    className: 'gia-pill-tab',
                    'aria-selected': filter === tab.key,
                    onClick: () => setFilter(tab.key),
                  }, `${pickLabel(tab.label, tab.labelEn, lang)} ${count}`);
                }),
              ),
              h('div', { style: { display: 'grid', gap: '6px' } },
                h('div', { className: 'gia-queue-head' },
                  h('div', null,
                    h('h2', null, pickLabel(queueCfg.title, queueCfg.titleEn, lang)),
                    queueCfg.subtitle && h('p', { className: 'gia-queue-sub' }, pickLabel(queueCfg.subtitle, queueCfg.subtitleEn, lang)),
                  ),
                  h('div', { className: 'gia-row' },
                    visiblePendingList.length > 0 && h('button', {
                      type: 'button',
                      className: 'gia-btn gia-btn-sm',
                      onClick: () => {
                        const next = new Set(checkedIds);
                        if (allVisibleChecked) {
                          for (const item of visiblePendingList) next.delete(item.id);
                        } else {
                          for (const item of visiblePendingList) next.add(item.id);
                        }
                        setCheckedIds(next);
                      },
                    }, allVisibleChecked ? t('clearSelect') : t('selectAllPending')),
                    h('button', {
                      type: 'button',
                      className: 'gia-btn gia-btn-sm',
                      onClick: () => void load(),
                    }, pickLabel(queueCfg.refreshLabel, queueCfg.refreshLabelEn, lang)),
                  ),
                ),
                h('input', {
                  className: 'gia-input',
                  type: 'search',
                  value: searchQuery,
                  placeholder: t('searchPlaceholder'),
                  onChange: (e) => setSearchQuery(e.target.value),
                }),
              ),
              h('div', { className: 'gia-queue-scroll' },
                visibleIssues.length
                  ? visibleIssues.map((item, idx) => {
                      const canBatch = isPendingStatus(item.status);
                      const isChecked = checkedIds.has(item.id);
                      const delivCount = item.deliverables?.length || 0;
                      const isSelected = selectedIssue?.id === item.id;
                      return h('div', {
                        key: item.id,
                        className: 'gia-q-item',
                        tabIndex: 0,
                        role: 'button',
                        'aria-pressed': isSelected,
                        'data-selected': isSelected,
                        onClick: () => setSelectedId(item.id),
                        onKeyDown: (e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setSelectedId(item.id);
                          }
                        },
                      },
                        canBatch
                          ? h('input', {
                              type: 'checkbox',
                              checked: isChecked,
                              'aria-label': item.title,
                              onClick: (e) => e.stopPropagation(),
                              onKeyDown: (e) => e.stopPropagation(),
                              onChange: (e) => {
                                const next = new Set(checkedIds);
                                if (e.target.checked) next.add(item.id);
                                else next.delete(item.id);
                                setCheckedIds(next);
                              },
                            })
                          : h('span', { style: { fontSize: '.76rem', color: 'var(--dsw-alias-label-secondary)', width: '14px', textAlign: 'center' } }, idx + 1),
                        h('div', { className: 'gia-q-main' },
                          h('span', { className: 'gia-q-title' }, item.title),
                          h('span', { className: 'gia-q-sub' },
                            `${item.selectedWorkspace?.title || t('defaultWorkspace')} · ${artifactLabel(item.artifactSpec?.type || 'other', lang)}${delivCount ? ` · ${delivCount} ${t('filesUnit')}` : ''}`,
                          ),
                        ),
                        h('span', {
                          className: 'gia-q-badge',
                          'data-status': item.status,
                          'data-phase': PHASE_BADGES[item.sessionPhase] ? 'waiting' : undefined,
                        },
                          PHASE_BADGES[item.sessionPhase]
                            ? pickLabel(PHASE_BADGES[item.sessionPhase].zh, PHASE_BADGES[item.sessionPhase].en, lang)
                            : t(item.status),
                        ),
                      );
                    })
                  : h('p', { style: { fontSize: '.82rem', color: 'var(--dsw-alias-label-secondary)', margin: '12px 4px' } }, t('emptyQueue')),
              ),
              checkedIds.size > 0 && h('div', { className: 'gia-row', style: { justifyContent: 'space-between' } },
                h('button', {
                  type: 'button',
                  className: 'gia-btn gia-btn-primary',
                  style: { width: '100%' },
                  disabled: batchBusy,
                  onClick: handleBatchConfirm,
                }, batchBusy
                  ? t('batchConfirming')
                  : `${pickLabel(queueCfg.batchActionLabel, queueCfg.batchActionLabelEn, lang)} (${checkedIds.size})`),
              ),
            ),
          ),
          h('section', { className: 'gia-card-surface gia-right-card' },
            selectedIssue
              ? h('div', { className: 'gia-detail-header' },
                  h('div', { style: { display: 'grid', gap: '5px', minWidth: 0, flex: '1 1 300px' } },
                    h('div', { className: 'gia-detail-title-wrap' },
                      rightCfg.detailHeader.accentBar !== false && h('span', { className: 'gia-accent-bar' }),
                      h('h2', { className: 'gia-detail-title', title: selectedIssue.title }, selectedIssue.title),
                      h('span', {
                        className: 'gia-q-badge gia-detail-badge',
                        'data-status': selectedIssue.status,
                        'data-phase': PHASE_BADGES[selectedIssue.sessionPhase] ? 'waiting' : undefined,
                      },
                        PHASE_BADGES[selectedIssue.sessionPhase]
                          ? pickLabel(PHASE_BADGES[selectedIssue.sessionPhase].zh, PHASE_BADGES[selectedIssue.sessionPhase].en, lang)
                          : t(selectedIssue.status),
                      ),
                    ),
                    rightCfg.detailHeader.showStepper !== false && h('div', { className: 'gia-stepper' },
                      stepDefs.map((st, idx) =>
                        h('span', { key: st.key, style: { display: 'inline-flex', alignItems: 'center', gap: '6px' } },
                          h('span', { className: 'gia-step-chip', 'data-state': steps[st.key] || 'idle' },
                            `${idx + 1}. ${pickLabel(st.label, st.labelEn, lang)}`,
                          ),
                          idx < stepDefs.length - 1 && h('span', null, '→'),
                        ),
                      ),
                    ),
                  ),
                  h('div', { className: 'gia-row' },
                    selectedIssue.sessionId && h('button', {
                      type: 'button',
                      className: 'gia-btn',
                      disabled: syncing,
                      onClick: handleSyncSelected,
                    }, syncing ? t('syncing') : t('syncIssue')),
                    selectedIssue.sessionId && h('button', {
                      type: 'button',
                      className: 'gia-btn',
                      onClick: () => ctx.uiWorkspace.openSession(selectedIssue.sessionId),
                    }, t('openSession')),
                  ),
                )
              : h('div', { className: 'gia-detail-header' },
                  h('div', { className: 'gia-detail-title-wrap' },
                    rightCfg.detailHeader.accentBar !== false && h('span', { className: 'gia-accent-bar' }),
                    h('h2', { className: 'gia-detail-title' }, pickLabel(headerCfg.title, headerCfg.titleEn, lang)),
                  ),
                ),
            h('div', { className: 'gia-detail-body' },
              selectedIssue
                ? [
                    selectedCanConfirm && h(ConfirmCard, {
                      key: 'confirm-card',
                      issue: selectedIssue,
                      workspaces,
                      wsId,
                      onChangeWsId: (val) => {
                        controlDirty.current = true;
                        setWsId(val);
                      },
                      expectItems,
                      onChangeExpectItems: (updater) => {
                        controlDirty.current = true;
                        setExpectItems(updater);
                      },
                      controlBusy,
                      lang,
                      t,
                      onAnalyzeArtifacts: () => void handleDropdownAction('analyze_artifacts'),
                      onConfirm: handlePrimaryConfirmOrRedispatch,
                    }),
                    ...sections.map((sec) => renderDetailSection(sec)),
                  ]
                : h('p', { style: { color: 'var(--dsw-alias-label-secondary)', margin: '24px 0' } }, t('noSelection')),
            ),
            selectedIssue && selectedIssue.status !== 'completed' && h('section', { className: 'gia-run-card' },
              h('div', { className: 'gia-row', style: { justifyContent: 'space-between' } },
                h('label', { style: { display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '.78rem', color: 'var(--dsw-alias-label-secondary)', cursor: 'pointer' } },
                  h('input', {
                    type: 'checkbox',
                    checked: autoAdvance,
                    onChange: (e) => setAutoAdvance(e.target.checked),
                  }),
                  pickLabel(controlCfg.autoAdvanceToggle, controlCfg.autoAdvanceToggleEn, lang),
                ),
                h('div', { className: 'gia-btn-group', ref: menuRef },
                  h('button', {
                    type: 'button',
                    className: 'gia-btn gia-btn-primary',
                    disabled: controlBusy || selectedIsRunning,
                    onClick: handlePrimaryConfirmOrRedispatch,
                  }, controlBusy
                    ? t('confirming')
                    : selectedCanConfirm
                      ? pickLabel(controlCfg.primaryAction, controlCfg.primaryActionEn, lang)
                      : pickLabel(controlCfg.reDispatchAction, controlCfg.reDispatchActionEn, lang)),
                  h('button', {
                    type: 'button',
                    className: 'gia-btn gia-btn-primary gia-btn-caret',
                    disabled: controlBusy || selectedIsRunning,
                    'aria-label': t('moreActions'),
                    'aria-expanded': menuOpen,
                    onClick: () => setMenuOpen((v) => !v),
                  }, '▾'),
                  menuOpen && h('div', { className: 'gia-dropdown', role: 'menu' },
                    h('button', {
                      type: 'button',
                      role: 'menuitem',
                      className: 'gia-dropdown-item',
                      onClick: () => void handleDropdownAction('retry_triage'),
                    }, t('retryTriage')),
                    h('button', {
                      type: 'button',
                      role: 'menuitem',
                      className: 'gia-dropdown-item',
                      onClick: () => void handleDropdownAction('analyze_artifacts'),
                    }, t('analyzeArtifacts')),
                    selectedCanConfirm && h('button', {
                      type: 'button',
                      role: 'menuitem',
                      className: 'gia-dropdown-item',
                      onClick: () => void handleDropdownAction('retry_dispatch'),
                    }, t('retryDispatch')),
                  ),
                ),
              ),
            ),
            h(ComposerFields, {
              ...sharedComposerProps,
              variant: 'dock',
              composerRef,
              submitLabel: pickLabel(composerCfg.submitLabel, composerCfg.submitLabelEn, lang),
            }),
          ),
        ),
        h(NewProposalModal, {
          open: showNewProposal,
          onClose: closeNewProposalModal,
          titleRef: newProposalTitleRef,
          error,
          submitting,
          t,
          composerProps: {
            ...sharedComposerProps,
            composerRef: modalComposerRef,
          },
        }),
        h(SettingsModal, {
          open: showSettings,
          onClose: closeSettingsModal,
          titleRef: settingsTitleRef,
          modalError,
          rootDraft,
          onChangeRootDraft: setRootDraft,
          onPickDirectory: handlePickDirectory,
          onResetDefaultDir: () => setRootDraft('C:\\.global_agent_proxy'),
          providerDraft,
          modelDraft,
          onChangeModelSelect: (e) => {
            const val = e.target.value;
            if (!val) {
              setProviderDraft('');
              setModelDraft('');
            } else {
              const idx = val.indexOf('::');
              setProviderDraft(val.slice(0, idx));
              setModelDraft(val.slice(idx + 2));
            }
          },
          defaultModel,
          modelCatalog,
          catalogHasDraft,
          manualModel,
          onToggleManualModel: () => setManualModel((v) => !v),
          onChangeProviderDraft: setProviderDraft,
          onChangeModelDraft: setModelDraft,
          savingSettings,
          onSave: handleSaveSettings,
          t,
        }),
      );
    }

    function RootPanel({ ctx }) {
      const t = ctx.locale.bind(panelId);
      return h(PluginErrorBoundary, { t }, h(Page, { ctx }));
    }

    return {
      inject: ['slots', 'locale', 'uiWorkspace', 'layout'],
      apply(ctx) {
        for (const [locale, dict] of Object.entries(locales)) {
          ctx.effect(() => ctx.locale.register(panelId, locale, dict));
        }
        const t = ctx.locale.bind(panelId);
        ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: panelId }, () => h(RootPanel, { ctx })));
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: panelId,
          order: 37,
          label: () => t('title'),
        }, Icon));
      },
    };
  },
});
