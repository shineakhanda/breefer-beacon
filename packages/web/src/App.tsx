import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api/client';
import type {
  CredentialRecord,
  ExecutionRun,
  NodeCatalogItem,
  ProviderCatalogItem,
  WorkflowDefinition,
  WorkflowEdge,
  WorkflowNode,
  WorkflowVersion,
} from './api/types';
import { AnalyticsView } from './components/AnalyticsView';
import { CommandPalette } from './components/CommandPalette';
import { CredentialsView } from './components/CredentialsView';
import { CustomNodesView } from './components/CustomNodesView';
import { PolicyView } from './components/PolicyView';
import { RunsView } from './components/RunsView';
import { SchemaForm } from './components/SchemaForm';
import { VersionsModal } from './components/VersionsModal';
import { WorkflowCanvas } from './components/WorkflowCanvas';
import { useI18n, type SupportedLocale } from './i18n/I18nContext';

type ActiveTab = 'editor' | 'runs' | 'analytics' | 'credentials' | 'policy' | 'custom';

interface GraphSnapshot {
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
}

export function App() {
  const { t, locale, setLocale } = useI18n();

  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      const saved =
        typeof window !== 'undefined' && typeof window.localStorage?.getItem === 'function'
          ? window.localStorage.getItem('breefer.theme')
          : null;
      return saved === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });
  const [activeTab, setActiveTab] = useState<ActiveTab>('editor');

  const [nodeCatalog, setNodeCatalog] = useState<NodeCatalogItem[]>([]);
  const [providers, setProviders] = useState<ProviderCatalogItem[]>([]);
  const [credentials, setCredentials] = useState<CredentialRecord[]>([]);
  const [workflows, setWorkflows] = useState<WorkflowDefinition[]>([]);
  const [activeWorkflow, setActiveWorkflow] = useState<WorkflowDefinition | null>(null);

  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);

  const [undoStack, setUndoStack] = useState<GraphSnapshot[]>([]);
  const [redoStack, setRedoStack] = useState<GraphSnapshot[]>([]);

  const [paletteOpen, setPaletteOpen] = useState(false);
  const [versionsOpen, setVersionsOpen] = useState(false);
  const [versions, setVersions] = useState<WorkflowVersion[]>([]);

  const [saving, setSaving] = useState(false);
  const [running, setRunning] = useState(false);
  const [liveRun, setLiveRun] = useState<ExecutionRun | null>(null);
  const [streamText, setStreamText] = useState('');
  const [importWarnings, setImportWarnings] = useState<string[]>([]);
  const [bannerError, setBannerError] = useState<string | null>(null);

  const clipboardNodeRef = useRef<WorkflowNode | null>(null);
  const yamlFileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      if (typeof window !== 'undefined' && typeof window.localStorage?.setItem === 'function') {
        window.localStorage.setItem('breefer.theme', theme);
      }
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  const loadBootstrap = useCallback(async () => {
    const [nodesRes, wfRes, credRes] = await Promise.all([
      api.getNodes(),
      api.listWorkflows(),
      api.listCredentials(),
    ]);
    setNodeCatalog(nodesRes.items);
    setWorkflows(wfRes.items);
    setCredentials(credRes.items);

    const firstWf = wfRes.items[0] ?? null;
    setActiveWorkflow((prev) => {
      if (prev) {
        return wfRes.items.find((w) => w.id === prev.id) ?? firstWf;
      }
      return firstWf;
    });
  }, []);

  const refreshProviders = useCallback(async (workflowId?: string) => {
    const res = await api.getProviders(workflowId);
    setProviders(res.items);
  }, []);

  useEffect(() => {
    void loadBootstrap().catch((err) =>
      setBannerError(err instanceof Error ? err.message : 'Failed to load workspace'),
    );
  }, [loadBootstrap]);

  useEffect(() => {
    void refreshProviders(activeWorkflow?.id).catch(() => {});
  }, [activeWorkflow?.id, refreshProviders]);

  const mutateGraph = useCallback(
    (updater: (prev: WorkflowDefinition) => WorkflowDefinition, recordHistory = true) => {
      setActiveWorkflow((prev) => {
        if (!prev) return prev;
        if (recordHistory) {
          setUndoStack((u) => [...u.slice(-29), { nodes: prev.nodes, edges: prev.edges }]);
          setRedoStack([]);
        }
        return updater(prev);
      });
    },
    [],
  );

  const handleUndo = useCallback(() => {
    setActiveWorkflow((prev) => {
      if (!prev || undoStack.length === 0) return prev;
      const last = undoStack[undoStack.length - 1];
      if (!last) return prev;
      setUndoStack((u) => u.slice(0, -1));
      setRedoStack((r) => [...r, { nodes: prev.nodes, edges: prev.edges }]);
      return { ...prev, nodes: last.nodes, edges: last.edges };
    });
  }, [undoStack]);

  const handleRedo = useCallback(() => {
    setActiveWorkflow((prev) => {
      if (!prev || redoStack.length === 0) return prev;
      const next = redoStack[redoStack.length - 1];
      if (!next) return prev;
      setRedoStack((r) => r.slice(0, -1));
      setUndoStack((u) => [...u, { nodes: prev.nodes, edges: prev.edges }]);
      return { ...prev, nodes: next.nodes, edges: next.edges };
    });
  }, [redoStack]);

  // Global keyboard shortcuts (Ctrl+K, Delete, Undo/Redo, Copy/Paste)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      const isInput =
        target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT';

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
        return;
      }

      if (isInput || activeTab !== 'editor') return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }

      if (
        (e.ctrlKey || e.metaKey) &&
        e.key.toLowerCase() === 'c' &&
        selectedNodeId &&
        activeWorkflow
      ) {
        const node = activeWorkflow.nodes.find((n) => n.id === selectedNodeId);
        if (node) clipboardNodeRef.current = structuredClone(node);
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v' && clipboardNodeRef.current) {
        e.preventDefault();
        const copied = clipboardNodeRef.current;
        const newId = `node-${Date.now()}`;
        mutateGraph((prev) => ({
          ...prev,
          nodes: [
            ...prev.nodes,
            {
              ...structuredClone(copied),
              id: newId,
              name: `${copied.name} (copy)`,
              position: { x: copied.position.x + 40, y: copied.position.y + 40 },
            },
          ],
        }));
        setSelectedNodeId(newId);
        return;
      }

      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedNodeId) {
          mutateGraph((prev) => ({
            ...prev,
            nodes: prev.nodes.filter((n) => n.id !== selectedNodeId),
            edges: prev.edges.filter(
              (ed) => ed.sourceNodeId !== selectedNodeId && ed.targetNodeId !== selectedNodeId,
            ),
          }));
          setSelectedNodeId(null);
        } else if (selectedEdgeId) {
          mutateGraph((prev) => ({
            ...prev,
            edges: prev.edges.filter((ed) => ed.id !== selectedEdgeId),
          }));
          setSelectedEdgeId(null);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeTab,
    activeWorkflow,
    handleRedo,
    handleUndo,
    mutateGraph,
    selectedEdgeId,
    selectedNodeId,
  ]);

  const handleAddNode = (catalogItem: NodeCatalogItem) => {
    if (!activeWorkflow) return;
    const defaults: Record<string, unknown> = {};
    for (const p of catalogItem.parameters) {
      if (p.defaultValue !== undefined) defaults[p.name] = p.defaultValue;
    }
    const newNode: WorkflowNode = {
      id: `node-${Date.now()}`,
      type: catalogItem.id,
      name: catalogItem.name,
      position: {
        x: 100 + activeWorkflow.nodes.length * 40,
        y: 100 + (activeWorkflow.nodes.length % 4) * 40,
      },
      parameters: defaults,
    };
    mutateGraph((prev) => ({ ...prev, nodes: [...prev.nodes, newNode] }));
    setSelectedNodeId(newNode.id);
  };

  const handleNewWorkflow = async () => {
    setBannerError(null);
    const created = await api.createWorkflow({
      name: t('workflow.untitled'),
      description: '',
      nodes: [],
      edges: [],
      settings: {},
    });
    setWorkflows((prev) => [created, ...prev]);
    setActiveWorkflow(created);
    setSelectedNodeId(null);
    setUndoStack([]);
    setRedoStack([]);
  };

  const handleSaveWorkflow = async () => {
    if (!activeWorkflow) return;
    setSaving(true);
    setBannerError(null);
    try {
      const saved = await api.saveWorkflow(activeWorkflow.id, activeWorkflow, 'Saved from editor');
      setActiveWorkflow(saved);
      setWorkflows((prev) => prev.map((w) => (w.id === saved.id ? saved : w)));
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteWorkflow = async () => {
    if (!activeWorkflow) return;
    await api.deleteWorkflow(activeWorkflow.id);
    const remaining = workflows.filter((w) => w.id !== activeWorkflow.id);
    setWorkflows(remaining);
    setActiveWorkflow(remaining[0] ?? null);
    setSelectedNodeId(null);
  };

  const executeAndStream = async (
    workflowId: string,
    payload: {
      mode: 'manual' | 'dry_run' | 'replay';
      replayFromRunId?: string;
      replayFromNodeId?: string;
    },
  ) => {
    setRunning(true);
    setBannerError(null);
    setStreamText('');
    setLiveRun(null);

    try {
      const started = await api.runWorkflow(workflowId, payload);
      const source = new EventSource(`/api/runs/${encodeURIComponent(started.runId)}/stream`);

      source.addEventListener('node:stream', (ev: Event) => {
        const msg = ev as MessageEvent<string>;
        const parsed = JSON.parse(msg.data) as { delta: string };
        if (parsed.delta) {
          setStreamText((prev) => prev + parsed.delta);
        }
      });

      source.addEventListener('run:completed', (ev: Event) => {
        const msg = ev as MessageEvent<string>;
        const parsed = JSON.parse(msg.data) as { run: ExecutionRun };
        setLiveRun(parsed.run);
        setRunning(false);
        source.close();
      });

      source.onerror = () => {
        void api
          .getRun(started.runId)
          .then((r) => setLiveRun(r))
          .catch(() => {});
        setRunning(false);
        source.close();
      };
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Execution failed');
      setRunning(false);
    }
  };

  const handleRun = async (mode: 'manual' | 'dry_run') => {
    if (!activeWorkflow) return;
    const saved = await api.saveWorkflow(activeWorkflow.id, activeWorkflow, `Run (${mode})`);
    setActiveWorkflow(saved);
    setWorkflows((prev) => prev.map((w) => (w.id === saved.id ? saved : w)));
    await executeAndStream(saved.id, { mode });
  };

  const handleExportYaml = async () => {
    if (!activeWorkflow) return;
    const yamlText = await api.exportWorkflowYaml(activeWorkflow.id);
    const blob = new Blob([yamlText], { type: 'application/yaml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeWorkflow.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.yaml`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = async (file: File) => {
    setImportWarnings([]);
    setBannerError(null);
    const text = await file.text();
    let parsed: unknown = null;
    try {
      parsed = JSON.parse(text) as unknown;
    } catch {
      parsed = null;
    }
    const looksN8n =
      parsed !== null &&
      typeof parsed === 'object' &&
      !Array.isArray(parsed) &&
      'connections' in parsed &&
      'nodes' in parsed;

    let imported: WorkflowDefinition;
    if (looksN8n) {
      const res = await api.importN8nWorkflow({ workflow: parsed });
      imported = res.workflow;
      setImportWarnings(res.warnings);
    } else {
      imported = await api.importWorkflowYaml(text);
    }
    setWorkflows((prev) => [imported, ...prev]);
    setActiveWorkflow(imported);
    setSelectedNodeId(null);
  };

  const handleOpenVersions = async () => {
    if (!activeWorkflow) return;
    const res = await api.listVersions(activeWorkflow.id);
    setVersions(res.items);
    setVersionsOpen(true);
  };

  const handleRollback = async (version: number) => {
    if (!activeWorkflow) return;
    const rolled = await api.rollbackWorkflow(activeWorkflow.id, version);
    setActiveWorkflow(rolled);
    setWorkflows((prev) => prev.map((w) => (w.id === rolled.id ? rolled : w)));
    setVersionsOpen(false);
  };

  const selectedNode = activeWorkflow?.nodes.find((n) => n.id === selectedNodeId) ?? null;
  const selectedNodeDef = selectedNode
    ? (nodeCatalog.find((c) => c.id === selectedNode.type) ?? null)
    : null;

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-group">
          <div className="brand">{t('app.name')}</div>
          <nav className="nav-tabs" role="tablist" aria-label={t('app.name')}>
            {(['editor', 'runs', 'analytics', 'credentials', 'policy', 'custom'] as const).map(
              (tab) => (
                <button
                  key={tab}
                  type="button"
                  role="tab"
                  aria-selected={activeTab === tab}
                  className="nav-tab"
                  onClick={() => setActiveTab(tab)}
                >
                  {t(`nav.${tab}`)}
                </button>
              ),
            )}
          </nav>
        </div>

        <div className="topbar-group">
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setPaletteOpen(true)}
            title="Ctrl+K"
          >
            {t('nav.commandPalette')}
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
          >
            {theme === 'light' ? t('theme.dark') : t('theme.light')}
          </button>
          <label htmlFor="lang-select" className="field-label" style={{ display: 'none' }}>
            {t('lang.label')}
          </label>
          <select
            id="lang-select"
            aria-label={t('lang.label')}
            className="select"
            style={{ width: 130, padding: '3px 6px' }}
            value={locale}
            onChange={(e) => setLocale(e.target.value as SupportedLocale)}
          >
            <option value="en">{t('lang.en')}</option>
            <option value="ar">{t('lang.ar')}</option>
          </select>
        </div>
      </header>

      {activeTab === 'editor' && (
        <main className="editor-layout">
          <aside className="sidebar">
            <div className="panel-header">
              <span>{t('palette.workflows')}</span>
              <div style={{ display: 'flex', gap: 4 }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => void handleNewWorkflow()}
                >
                  + {t('workflow.new')}
                </button>
              </div>
            </div>
            <div
              className="scroll-section"
              style={{ maxHeight: 210, borderBottom: '1px solid var(--border-subtle)' }}
            >
              {workflows.map((wf) => (
                <button
                  key={wf.id}
                  type="button"
                  className={`list-item${activeWorkflow?.id === wf.id ? ' active' : ''}`}
                  onClick={() => {
                    setActiveWorkflow(wf);
                    setSelectedNodeId(null);
                    setUndoStack([]);
                    setRedoStack([]);
                  }}
                >
                  <span style={{ fontWeight: 600 }}>{wf.name}</span>
                  <span style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>
                    v{wf.version} · {t('workflow.nodeCount', { count: wf.nodes.length })}
                  </span>
                </button>
              ))}
              <input
                ref={yamlFileInputRef}
                type="file"
                accept=".yaml,.yml,.json"
                style={{ display: 'none' }}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleImportFile(f);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                className="btn btn-sm"
                style={{ marginTop: 4 }}
                onClick={() => yamlFileInputRef.current?.click()}
              >
                {t('workflow.importYaml')}
              </button>
            </div>

            <div className="panel-header">
              <span>{t('palette.title')}</span>
            </div>
            <div className="scroll-section">
              {nodeCatalog.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="list-item"
                  disabled={!activeWorkflow}
                  onClick={() => handleAddNode(item)}
                >
                  <span style={{ fontWeight: 600 }}>{item.name}</span>
                  <span style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>
                    {item.category}
                  </span>
                </button>
              ))}
            </div>
          </aside>

          {activeWorkflow ? (
            <section className="workspace-main">
              <div className="editor-toolbar">
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 1 }}>
                  <input
                    aria-label={t('workflow.untitled')}
                    className="input"
                    style={{ maxWidth: 260, fontWeight: 600 }}
                    value={activeWorkflow.name}
                    onChange={(e) =>
                      mutateGraph((prev) => ({ ...prev, name: e.target.value }), false)
                    }
                  />
                  <span style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>
                    v{activeWorkflow.version} ·{' '}
                    {t('workflow.nodeCount', { count: activeWorkflow.nodes.length })} ·{' '}
                    {t('workflow.edgeCount', { count: activeWorkflow.edges.length })}
                  </span>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => void handleOpenVersions()}
                  >
                    {t('workflow.versions')}
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => void handleExportYaml()}
                  >
                    {t('workflow.exportYaml')}
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={saving}
                    onClick={() => void handleSaveWorkflow()}
                  >
                    {saving ? t('workflow.saving') : t('workflow.save')}
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={running}
                    onClick={() => void handleRun('dry_run')}
                  >
                    {t('workflow.dryRun')}
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    disabled={running}
                    onClick={() => void handleRun('manual')}
                  >
                    {running ? t('workflow.running') : t('workflow.run')}
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-danger"
                    onClick={() => void handleDeleteWorkflow()}
                  >
                    {t('workflow.delete')}
                  </button>
                </div>
              </div>

              <WorkflowCanvas
                nodes={activeWorkflow.nodes}
                edges={activeWorkflow.edges}
                catalog={nodeCatalog}
                selectedNodeId={selectedNodeId}
                selectedEdgeId={selectedEdgeId}
                canUndo={undoStack.length > 0}
                canRedo={redoStack.length > 0}
                onSelectNode={setSelectedNodeId}
                onSelectEdge={setSelectedEdgeId}
                onMoveNode={(nodeId, x, y) =>
                  mutateGraph(
                    (prev) => ({
                      ...prev,
                      nodes: prev.nodes.map((n) =>
                        n.id === nodeId ? { ...n, position: { x, y } } : n,
                      ),
                    }),
                    false,
                  )
                }
                onConnect={(sourceNodeId, sourcePort, targetNodeId, targetPort) => {
                  const exists = activeWorkflow.edges.some(
                    (e) =>
                      e.sourceNodeId === sourceNodeId &&
                      e.sourcePort === sourcePort &&
                      e.targetNodeId === targetNodeId &&
                      e.targetPort === targetPort,
                  );
                  if (exists) return;
                  mutateGraph((prev) => ({
                    ...prev,
                    edges: [
                      ...prev.edges,
                      {
                        id: `edge-${Date.now()}`,
                        sourceNodeId,
                        sourcePort,
                        targetNodeId,
                        targetPort,
                      },
                    ],
                  }));
                }}
                onUndo={handleUndo}
                onRedo={handleRedo}
              />

              <div className="execution-drawer">
                <div className="panel-header">
                  <span>{t('execution.title')}</span>
                  {liveRun && (
                    <span className="mono" style={{ textTransform: 'none', fontWeight: 500 }}>
                      {t('execution.status', { status: liveRun.status })} ·{' '}
                      {t('execution.correlationId', { id: liveRun.correlationId })}
                    </span>
                  )}
                </div>
                <div className="execution-body">
                  {importWarnings.length > 0 && (
                    <div className="notice-inline">
                      <div className="field-label">{t('execution.importWarnings')}</div>
                      <pre className="pre-box">{importWarnings.join('\n')}</pre>
                    </div>
                  )}
                  {bannerError && <div className="error-inline">{bannerError}</div>}

                  {streamText && (
                    <div>
                      <div className="field-label">{t('execution.streamLabel')}</div>
                      <pre className="pre-box">{streamText}</pre>
                    </div>
                  )}

                  {liveRun ? (
                    <>
                      {liveRun.error && (
                        <div className="error-inline">
                          <div>{liveRun.error.message}</div>
                          <div>{t('execution.fixLabel', { hint: liveRun.error.fixHint })}</div>
                        </div>
                      )}
                      {liveRun.nodeExecutions.map((ne) => (
                        <div
                          key={ne.id}
                          style={{ display: 'flex', flexDirection: 'column', gap: 4 }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <strong>{ne.nodeName}</strong>
                            <span className={`badge badge-${ne.status}`}>{ne.status}</span>
                            {ne.durationMs !== undefined && (
                              <span>{t('common.ms', { value: ne.durationMs })}</span>
                            )}
                          </div>
                          <pre className="pre-box">
                            {JSON.stringify(ne.error ?? ne.output, null, 2)}
                          </pre>
                        </div>
                      ))}
                    </>
                  ) : (
                    !streamText && (
                      <div style={{ color: 'var(--text-muted)' }}>{t('execution.noRunYet')}</div>
                    )
                  )}
                </div>
              </div>
            </section>
          ) : (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--text-muted)',
              }}
            >
              {t('workflow.emptyState')}
            </div>
          )}

          <aside className="inspector">
            <div className="panel-header" style={{ paddingInline: 0 }}>
              <span>{t('inspector.title')}</span>
            </div>

            {selectedNode && selectedNodeDef ? (
              <>
                <div className="field-group">
                  <label className="field-label" htmlFor="insp-node-name">
                    {t('inspector.nodeName')}
                  </label>
                  <input
                    id="insp-node-name"
                    className="input"
                    value={selectedNode.name}
                    onChange={(e) =>
                      mutateGraph(
                        (prev) => ({
                          ...prev,
                          nodes: prev.nodes.map((n) =>
                            n.id === selectedNode.id ? { ...n, name: e.target.value } : n,
                          ),
                        }),
                        false,
                      )
                    }
                  />
                </div>

                {selectedNodeDef.credentials.length > 0 && (
                  <div className="field-group">
                    <label className="field-label" htmlFor="insp-cred">
                      {t('inspector.credential')}
                    </label>
                    <select
                      id="insp-cred"
                      className="select"
                      value={selectedNode.credentialId ?? ''}
                      onChange={(e) =>
                        mutateGraph((prev) => ({
                          ...prev,
                          nodes: prev.nodes.map((n) =>
                            n.id === selectedNode.id
                              ? {
                                  ...n,
                                  ...(e.target.value ? { credentialId: e.target.value } : {}),
                                }
                              : n,
                          ),
                        }))
                      }
                    >
                      <option value="">{t('inspector.noCredential')}</option>
                      {credentials
                        .filter((c) =>
                          selectedNodeDef.credentials.some((req) => req.type === c.type),
                        )
                        .map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name} ({c.type})
                          </option>
                        ))}
                    </select>
                  </div>
                )}

                <SchemaForm
                  schema={selectedNodeDef.parameters}
                  values={selectedNode.parameters}
                  providers={providers}
                  onChange={(paramName, paramVal) =>
                    mutateGraph(
                      (prev) => ({
                        ...prev,
                        nodes: prev.nodes.map((n) =>
                          n.id === selectedNode.id
                            ? { ...n, parameters: { ...n.parameters, [paramName]: paramVal } }
                            : n,
                        ),
                      }),
                      false,
                    )
                  }
                />

                <div className="field-group">
                  <label className="field-label" htmlFor="insp-retry">
                    {t('inspector.retryAttempts')}
                  </label>
                  <input
                    id="insp-retry"
                    type="number"
                    min={1}
                    max={10}
                    className="input"
                    value={selectedNode.retryPolicy?.maxAttempts ?? 1}
                    onChange={(e) => {
                      const maxAttempts = Math.max(1, Number(e.target.value) || 1);
                      mutateGraph((prev) => ({
                        ...prev,
                        nodes: prev.nodes.map((n) =>
                          n.id === selectedNode.id
                            ? {
                                ...n,
                                retryPolicy: {
                                  maxAttempts,
                                  initialDelayMs: 500,
                                  backoffFactor: 2,
                                  maxDelayMs: 15_000,
                                },
                              }
                            : n,
                        ),
                      }));
                    }}
                  />
                </div>

                <label
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    fontSize: 'var(--text-sm)',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={Boolean(selectedNode.continueOnError)}
                    onChange={(e) =>
                      mutateGraph((prev) => ({
                        ...prev,
                        nodes: prev.nodes.map((n) =>
                          n.id === selectedNode.id
                            ? { ...n, continueOnError: e.target.checked }
                            : n,
                        ),
                      }))
                    }
                  />
                  <span>{t('inspector.continueOnError')}</span>
                </label>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 8 }}>
                  {liveRun && activeWorkflow && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() =>
                        void executeAndStream(activeWorkflow.id, {
                          mode: 'replay',
                          replayFromRunId: liveRun.id,
                          replayFromNodeId: selectedNode.id,
                        })
                      }
                    >
                      {t('inspector.replayFromNode')}
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-sm btn-danger"
                    onClick={() => {
                      mutateGraph((prev) => ({
                        ...prev,
                        nodes: prev.nodes.filter((n) => n.id !== selectedNode.id),
                        edges: prev.edges.filter(
                          (ed) =>
                            ed.sourceNodeId !== selectedNode.id &&
                            ed.targetNodeId !== selectedNode.id,
                        ),
                      }));
                      setSelectedNodeId(null);
                    }}
                  >
                    {t('inspector.deleteNode')}
                  </button>
                </div>
              </>
            ) : (
              <div style={{ color: 'var(--text-muted)', fontSize: 'var(--text-sm)' }}>
                {t('inspector.empty')}
              </div>
            )}
          </aside>
        </main>
      )}

      {activeTab === 'runs' && (
        <RunsView
          onReplay={(workflowId, runId, nodeId) => {
            const wf = workflows.find((w) => w.id === workflowId);
            if (wf) setActiveWorkflow(wf);
            setActiveTab('editor');
            void executeAndStream(workflowId, {
              mode: 'replay',
              replayFromRunId: runId,
              replayFromNodeId: nodeId,
            });
          }}
        />
      )}

      {activeTab === 'analytics' && <AnalyticsView />}

      {activeTab === 'credentials' && (
        <CredentialsView
          onChanged={() => {
            void api.listCredentials().then((r) => setCredentials(r.items));
          }}
        />
      )}

      {activeTab === 'policy' && (
        <PolicyView
          onPolicySaved={() => {
            void refreshProviders(activeWorkflow?.id);
          }}
        />
      )}

      {activeTab === 'custom' && (
        <CustomNodesView
          onChanged={() => {
            void api
              .getNodes()
              .then((res) => setNodeCatalog(res.items))
              .catch(() => {});
          }}
        />
      )}

      <CommandPalette
        open={paletteOpen}
        nodes={nodeCatalog}
        onClose={() => setPaletteOpen(false)}
        onAddNode={handleAddNode}
        onSaveWorkflow={() => void handleSaveWorkflow()}
        onDryRun={() => void handleRun('dry_run')}
        onRunWorkflow={() => void handleRun('manual')}
      />

      {activeWorkflow && (
        <VersionsModal
          open={versionsOpen}
          versions={versions}
          current={activeWorkflow}
          onClose={() => setVersionsOpen(false)}
          onRollback={(v) => void handleRollback(v)}
        />
      )}
    </div>
  );
}
