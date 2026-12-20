import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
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
import { CommandPalette } from './components/CommandPalette';
import { NodeIcon } from './components/NodeIcon';
import { SchemaForm } from './components/SchemaForm';
import { VersionsModal } from './components/VersionsModal';
import { WorkflowCanvas } from './components/WorkflowCanvas';
import { Icon } from './components/ui/Icon';
import { IconButton, LoadingState } from './components/ui/Primitives';
import { useI18n } from './i18n/I18nContext';
import { findNavItem, NAV_SECTIONS, type ViewId } from './navigation';
import { applyUiSettings, loadUiSettings, saveUiSettings, type UiSettings } from './ui-settings';
import { CATEGORY_ORDER, categorySlug, nodeTypeLabel } from './utils/category';

const OverviewView = lazy(() =>
  import('./components/OverviewView').then((module) => ({ default: module.OverviewView })),
);
const TemplatesView = lazy(() =>
  import('./components/TemplatesView').then((module) => ({ default: module.TemplatesView })),
);
const NodeLibraryView = lazy(() =>
  import('./components/NodeLibraryView').then((module) => ({ default: module.NodeLibraryView })),
);
const RunsView = lazy(() =>
  import('./components/RunsView').then((module) => ({ default: module.RunsView })),
);
const AnalyticsView = lazy(() =>
  import('./components/AnalyticsView').then((module) => ({ default: module.AnalyticsView })),
);
const ProvidersView = lazy(() =>
  import('./components/ProvidersView').then((module) => ({ default: module.ProvidersView })),
);
const PolicyView = lazy(() =>
  import('./components/PolicyView').then((module) => ({ default: module.PolicyView })),
);
const CredentialsView = lazy(() =>
  import('./components/CredentialsView').then((module) => ({ default: module.CredentialsView })),
);
const CustomNodesView = lazy(() =>
  import('./components/CustomNodesView').then((module) => ({ default: module.CustomNodesView })),
);
const McpView = lazy(() =>
  import('./components/McpView').then((module) => ({ default: module.McpView })),
);
const AdminView = lazy(() =>
  import('./components/AdminView').then((module) => ({ default: module.AdminView })),
);
const AppearanceModal = lazy(() =>
  import('./components/AppearanceModal').then((module) => ({
    default: module.AppearanceModal,
  })),
);

interface GraphSnapshot {
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
}

function autoArrangeGraph(nodes: WorkflowNode[], edges: WorkflowEdge[]): WorkflowNode[] {
  if (nodes.length === 0) return nodes;
  const nodeIds = new Set(nodes.map((n) => n.id));
  const indegree = new Map<string, number>();
  const adjacency = new Map<string, string[]>();
  for (const node of nodes) {
    indegree.set(node.id, 0);
    adjacency.set(node.id, []);
  }
  for (const edge of edges) {
    if (!nodeIds.has(edge.sourceNodeId) || !nodeIds.has(edge.targetNodeId)) continue;
    adjacency.get(edge.sourceNodeId)?.push(edge.targetNodeId);
    indegree.set(edge.targetNodeId, (indegree.get(edge.targetNodeId) ?? 0) + 1);
  }

  const levels = new Map<string, number>();
  const queue: string[] = [];
  for (const node of nodes) {
    if ((indegree.get(node.id) ?? 0) === 0) {
      queue.push(node.id);
      levels.set(node.id, 0);
    }
  }

  if (queue.length === 0) {
    return nodes.map((node, index) => ({
      ...node,
      position: { x: 100 + index * 270, y: 110 + (index % 3) * 120 },
    }));
  }

  let head = 0;
  while (head < queue.length) {
    const current = queue[head];
    head += 1;
    if (!current) continue;
    const level = levels.get(current) ?? 0;
    for (const next of adjacency.get(current) ?? []) {
      const nextLevel = Math.max(levels.get(next) ?? 0, level + 1);
      levels.set(next, nextLevel);
      const remaining = (indegree.get(next) ?? 0) - 1;
      indegree.set(next, remaining);
      if (remaining === 0) queue.push(next);
    }
  }

  let maxLevel = 0;
  for (const level of levels.values()) maxLevel = Math.max(maxLevel, level);
  for (const node of nodes) {
    if (!levels.has(node.id)) {
      maxLevel += 1;
      levels.set(node.id, maxLevel);
    }
  }

  const rowsByLevel = new Map<number, string[]>();
  for (const node of nodes) {
    const level = levels.get(node.id) ?? 0;
    const row = rowsByLevel.get(level) ?? [];
    row.push(node.id);
    rowsByLevel.set(level, row);
  }

  return nodes.map((node) => {
    const level = levels.get(node.id) ?? 0;
    const row = rowsByLevel.get(level) ?? [];
    const rowIndex = row.indexOf(node.id);
    return {
      ...node,
      position: { x: 80 + level * 300, y: 90 + rowIndex * 130 },
    };
  });
}

function SearchIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  );
}

export function App() {
  const { t, locale, languages, loadingLocale, setLocale } = useI18n();

  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      const saved =
        typeof window !== 'undefined' && typeof window.localStorage?.getItem === 'function'
          ? window.localStorage.getItem('breefer.theme')
          : null;
      return saved === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });
  const [activeTab, setActiveTab] = useState<ViewId>('overview');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [credentialPresetType, setCredentialPresetType] = useState<string | null>(null);
  const [uiSettings, setUiSettings] = useState<UiSettings>(() => loadUiSettings());
  const [appearanceOpen, setAppearanceOpen] = useState(false);
  const [workflowQuery, setWorkflowQuery] = useState('');
  const [paletteQuery, setPaletteQuery] = useState('');
  const [collapsedCategories, setCollapsedCategories] = useState<Record<string, boolean>>({});
  const [apiOnline, setApiOnline] = useState<boolean | null>(null);
  const [apiVersion, setApiVersion] = useState<string | null>(null);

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
  const [activeRunId, setActiveRunId] = useState<string | null>(null);
  const [liveRun, setLiveRun] = useState<ExecutionRun | null>(null);
  const [liveNodeStates, setLiveNodeStates] = useState<
    Record<string, { status: string; durationMs?: number }>
  >({});
  const [streamText, setStreamText] = useState('');
  const [importWarnings, setImportWarnings] = useState<string[]>([]);
  const [bannerError, setBannerError] = useState<string | null>(null);

  const clipboardNodeRef = useRef<WorkflowNode | null>(null);
  const yamlFileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    applyUiSettings(uiSettings, theme);
    saveUiSettings(uiSettings);
    try {
      if (typeof window !== 'undefined' && typeof window.localStorage?.setItem === 'function') {
        window.localStorage.setItem('breefer.theme', theme);
      }
    } catch {
      // ignore storage errors
    }
  }, [theme, uiSettings]);

  useEffect(() => {
    let active = true;
    const checkHealth = () => {
      api
        .getHealth()
        .then((res) => {
          if (!active) return;
          setApiOnline(true);
          if (res && typeof res.version === 'string') setApiVersion(res.version);
        })
        .catch(() => {
          if (active) setApiOnline(false);
        });
    };
    checkHealth();
    const timer = window.setInterval(checkHealth, 30_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  const changeTheme = useCallback((next: 'light' | 'dark') => {
    if (typeof document !== 'undefined') {
      const root = document.documentElement;
      root.classList.add('theme-transition-off');
      const finish = () => root.classList.remove('theme-transition-off');
      if (typeof window.requestAnimationFrame === 'function') {
        window.requestAnimationFrame(() => {
          window.requestAnimationFrame(finish);
        });
      } else {
        window.setTimeout(finish, 40);
      }
    }
    setTheme(next);
  }, []);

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

  const handleAddNode = (catalogItem: NodeCatalogItem, position?: { x: number; y: number }) => {
    if (!activeWorkflow) return;
    const defaults: Record<string, unknown> = {};
    for (const p of catalogItem.parameters) {
      if (p.defaultValue !== undefined) defaults[p.name] = p.defaultValue;
    }
    const newNode: WorkflowNode = {
      id: `node-${Date.now()}`,
      type: catalogItem.id,
      name: catalogItem.name,
      position: position ?? {
        x: 100 + activeWorkflow.nodes.length * 40,
        y: 100 + (activeWorkflow.nodes.length % 4) * 40,
      },
      parameters: defaults,
    };
    mutateGraph((prev) => ({ ...prev, nodes: [...prev.nodes, newNode] }));
    setSelectedNodeId(newNode.id);
  };

  const handleAddNodeFromLibrary = (catalogItem: NodeCatalogItem) => {
    setBannerError(null);
    if (activeWorkflow) {
      setActiveTab('editor');
      handleAddNode(catalogItem);
      return;
    }
    void (async () => {
      try {
        const created = await api.createWorkflow({
          name: t('workflow.untitled'),
          description: '',
          nodes: [],
          edges: [],
          settings: {},
        });
        const defaults: Record<string, unknown> = {};
        for (const parameter of catalogItem.parameters) {
          if (parameter.defaultValue !== undefined) {
            defaults[parameter.name] = parameter.defaultValue;
          }
        }
        const newNode: WorkflowNode = {
          id: `node-${Date.now()}`,
          type: catalogItem.id,
          name: catalogItem.name,
          position: { x: 100, y: 100 },
          parameters: defaults,
        };
        const withNode: WorkflowDefinition = { ...created, nodes: [newNode] };
        setWorkflows((prev) => [withNode, ...prev]);
        setActiveWorkflow(withNode);
        setSelectedNodeId(newNode.id);
        setUndoStack([]);
        setRedoStack([]);
        setActiveTab('editor');
      } catch (err) {
        setBannerError(err instanceof Error ? err.message : 'Failed to create workflow');
      }
    })();
  };

  const handleDropNode = (nodeType: string, x: number, y: number) => {
    const item = nodeCatalog.find((catalogItem) => catalogItem.id === nodeType);
    if (item) handleAddNode(item, { x, y });
  };

  const handleAutoArrange = () => {
    mutateGraph((prev) => ({
      ...prev,
      nodes: autoArrangeGraph(prev.nodes, prev.edges),
    }));
  };

  const toggleCategory = (category: string) => {
    setCollapsedCategories((prev) => ({ ...prev, [category]: !prev[category] }));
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
    setActiveTab('editor');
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
    setLiveNodeStates({});
    setActiveRunId(null);

    try {
      const started = await api.runWorkflow(workflowId, payload);
      setActiveRunId(started.runId);
      const source = new EventSource(`/api/runs/${encodeURIComponent(started.runId)}/stream`);

      source.addEventListener('node:started', (ev: Event) => {
        const msg = ev as MessageEvent<string>;
        const parsed = JSON.parse(msg.data) as { nodeId: string };
        if (parsed.nodeId) {
          setLiveNodeStates((prev) => ({
            ...prev,
            [parsed.nodeId]: { status: 'running' },
          }));
        }
      });

      source.addEventListener('node:completed', (ev: Event) => {
        const msg = ev as MessageEvent<string>;
        const parsed = JSON.parse(msg.data) as { nodeId: string; durationMs: number };
        if (parsed.nodeId) {
          setLiveNodeStates((prev) => ({
            ...prev,
            [parsed.nodeId]: { status: 'completed', durationMs: parsed.durationMs },
          }));
        }
      });

      source.addEventListener('node:failed', (ev: Event) => {
        const msg = ev as MessageEvent<string>;
        const parsed = JSON.parse(msg.data) as { nodeId: string };
        if (parsed.nodeId) {
          setLiveNodeStates((prev) => ({
            ...prev,
            [parsed.nodeId]: { status: 'failed' },
          }));
        }
      });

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
        setLiveNodeStates(
          Object.fromEntries(
            parsed.run.nodeExecutions.map((ne) => [
              ne.nodeId,
              {
                status: ne.status,
                ...(ne.durationMs !== undefined ? { durationMs: ne.durationMs } : {}),
              },
            ]),
          ),
        );
        setActiveRunId(null);
        setRunning(false);
        source.close();
      });

      source.onerror = () => {
        void api
          .getRun(started.runId)
          .then((run) => {
            setLiveRun(run);
            setLiveNodeStates(
              Object.fromEntries(
                run.nodeExecutions.map((ne) => [
                  ne.nodeId,
                  {
                    status: ne.status,
                    ...(ne.durationMs !== undefined ? { durationMs: ne.durationMs } : {}),
                  },
                ]),
              ),
            );
          })
          .catch(() => {});
        setActiveRunId(null);
        setRunning(false);
        source.close();
      };
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Execution failed');
      setActiveRunId(null);
      setRunning(false);
    }
  };

  const handleCancelLive = async () => {
    if (!activeRunId) return;
    setBannerError(null);
    try {
      const result = await api.cancelRun(activeRunId);
      if (!result.cancelled) {
        setBannerError(result.reason ?? t('runs.cancelUnavailable'));
      }
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : t('runs.cancelFailed'));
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

  const workflowQueryNorm = workflowQuery.trim().toLowerCase();
  const filteredWorkflows = workflows.filter(
    (wf) =>
      wf.name.toLowerCase().includes(workflowQueryNorm) ||
      wf.description.toLowerCase().includes(workflowQueryNorm),
  );

  const paletteQueryNorm = paletteQuery.trim().toLowerCase();
  const filteredCatalog = nodeCatalog.filter(
    (item) =>
      item.name.toLowerCase().includes(paletteQueryNorm) ||
      item.category.toLowerCase().includes(paletteQueryNorm) ||
      item.description.toLowerCase().includes(paletteQueryNorm) ||
      item.id.toLowerCase().includes(paletteQueryNorm),
  );
  const groupedNodes = new Map<string, NodeCatalogItem[]>();
  for (const item of filteredCatalog) {
    const list = groupedNodes.get(item.category) ?? [];
    list.push(item);
    groupedNodes.set(item.category, list);
  }
  const orderedCategories = [
    ...CATEGORY_ORDER.filter((category) => groupedNodes.has(category)),
    ...Array.from(groupedNodes.keys()).filter((category) => !CATEGORY_ORDER.includes(category)),
  ];

  const activeNav = findNavItem(activeTab);

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">
        {t('nav.skipToContent')}
      </a>
      {sidebarOpen && (
        <button
          type="button"
          className="sidebar-backdrop"
          aria-label={t('nav.closeSidebar')}
          onClick={() => setSidebarOpen(false)}
        />
      )}
      <aside className={`app-sidebar${sidebarOpen ? ' open' : ''}`}>
        <div className="sidebar-brand">
          <span className="brand-mark" aria-hidden="true">
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
            >
              <circle cx="12" cy="12" r="3.5" />
              <path d="M12 3v3M12 18v3M3 12h3M18 12h3" />
            </svg>
          </span>
          <div className="brand-text">
            <span>{t('app.name')}</span>
            <span className="brand-sub">{t('app.tagline')}</span>
          </div>
        </div>
        <nav className="sidebar-nav" aria-label={t('nav.primary')}>
          {NAV_SECTIONS.map((section) => (
            <div key={section.titleKey} className="nav-section">
              <div className="nav-section-title">{t(section.titleKey)}</div>
              {section.items.map((item) => {
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`nav-item${active ? ' active' : ''}`}
                    aria-current={active ? 'page' : undefined}
                    title={t(item.labelKey)}
                    onClick={() => {
                      setActiveTab(item.id);
                      setSidebarOpen(false);
                    }}
                  >
                    <span className="nav-item-icon">
                      <Icon name={item.icon} size={15} />
                    </span>
                    <span className="nav-item-label">{t(item.labelKey)}</span>
                    {item.id === 'editor' && workflows.length > 0 && (
                      <span className="nav-item-badge">{workflows.length}</span>
                    )}
                    {item.id === 'library' && nodeCatalog.length > 0 && (
                      <span className="nav-item-badge">{nodeCatalog.length}</span>
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>
        <div className="sidebar-footer">
          <span className={`status-dot${apiOnline === false ? ' offline' : ''}`} />
          <span>{apiOnline === false ? t('status.offline') : t('status.online')}</span>
          {apiVersion && (
            <span className="sidebar-version" title={t('overview.version')}>
              v{apiVersion}
            </span>
          )}
        </div>
      </aside>

      <header className="app-topbar">
        <div className="topbar-title-group">
          <button
            type="button"
            className="btn btn-sm icon-btn mobile-menu-btn"
            aria-label={t('nav.openSidebar')}
            title={t('nav.openSidebar')}
            onClick={() => setSidebarOpen((open) => !open)}
          >
            <Icon name="menu" size={15} />
          </button>
          <div className="topbar-title-block">
            <span className="topbar-title">{t(activeNav.labelKey)}</span>
            <span className="topbar-subtitle">{t(activeNav.subtitleKey)}</span>
          </div>
        </div>
        <div className="topbar-actions">
          <span
            className="status-pill"
            title={apiOnline === false ? t('status.offlineHint') : t('status.onlineHint')}
          >
            <span className={`status-dot${apiOnline === false ? ' offline' : ''}`} />
            {apiOnline === false ? t('status.offline') : t('status.online')}
          </span>
          <button
            type="button"
            className="btn btn-sm topbar-search"
            onClick={() => setPaletteOpen(true)}
            title={`${t('nav.commandPalette')} (Ctrl+K)`}
            aria-label={`${t('nav.commandPalette')} (Ctrl+K)`}
          >
            <Icon name="search" size={13} />
            <span>{t('topbar.searchPlaceholder')}</span>
            <kbd className="kbd">Ctrl K</kbd>
          </button>
          <label htmlFor="lang-select" className="sr-only">
            {t('lang.label')}
          </label>
          <select
            id="lang-select"
            aria-label={t('lang.label')}
            aria-busy={loadingLocale !== null}
            className="select topbar-lang-select"
            value={locale}
            disabled={loadingLocale !== null}
            title={loadingLocale ? t('topbar.languageLoading') : undefined}
            onChange={(e) => void setLocale(e.target.value)}
          >
            {languages.map((language) => (
              <option key={language.code} value={language.code}>
                {language.label}
                {language.dir === 'rtl' ? ' · RTL' : ''}
              </option>
            ))}
          </select>
          <IconButton
            icon={theme === 'light' ? 'moon' : 'sun'}
            label={theme === 'light' ? t('theme.dark') : t('theme.light')}
            onClick={() => changeTheme(theme === 'light' ? 'dark' : 'light')}
          />
          <IconButton
            icon="settings"
            label={t('appearance.title')}
            onClick={() => setAppearanceOpen(true)}
          />
        </div>
      </header>

      <main id="main-content" className={`app-main${activeTab === 'editor' ? ' editor-mode' : ''}`}>
        {activeTab === 'editor' && (
          <div className="editor-layout">
            <aside className="sidebar">
              <div className="sidebar-section workflows-section">
                <div className="panel-header">
                  <span>
                    {t('palette.workflows')} <span className="panel-count">{workflows.length}</span>
                  </span>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => void handleNewWorkflow()}
                  >
                    + {t('workflow.new')}
                  </button>
                </div>
                <div className="mini-search">
                  <SearchIcon />
                  <input
                    aria-label={t('workflow.searchPlaceholder')}
                    className="input"
                    placeholder={t('workflow.searchPlaceholder')}
                    value={workflowQuery}
                    onChange={(e) => setWorkflowQuery(e.target.value)}
                  />
                </div>
                <div className="scroll-section">
                  {filteredWorkflows.length === 0 && (
                    <div className="palette-empty">{t('workflow.noResults')}</div>
                  )}
                  {filteredWorkflows.map((wf) => (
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
              </div>

              <div className="sidebar-section palette-section">
                <div className="panel-header">
                  <span>
                    {t('palette.title')} <span className="panel-count">{nodeCatalog.length}</span>
                  </span>
                </div>
                <div className="mini-search">
                  <SearchIcon />
                  <input
                    aria-label={t('palette.searchPlaceholder')}
                    className="input"
                    placeholder={t('palette.searchPlaceholder')}
                    value={paletteQuery}
                    onChange={(e) => setPaletteQuery(e.target.value)}
                  />
                </div>
                <div className="scroll-section">
                  {orderedCategories.length === 0 && (
                    <div className="palette-empty">{t('palette.noResults')}</div>
                  )}
                  {orderedCategories.map((category) => {
                    const items = groupedNodes.get(category) ?? [];
                    const collapsed = Boolean(collapsedCategories[category]);
                    return (
                      <div key={category} className="palette-group">
                        <button
                          type="button"
                          className="palette-group-header"
                          onClick={() => toggleCategory(category)}
                          aria-expanded={!collapsed}
                        >
                          <span>
                            {category} ({items.length})
                          </span>
                          <span className="palette-group-caret">{collapsed ? '+' : '−'}</span>
                        </button>
                        {!collapsed &&
                          items.map((item) => (
                            <button
                              key={item.id}
                              type="button"
                              className={`palette-item cat-${categorySlug(item.category)}${
                                item.custom ? ' custom' : ''
                              }`}
                              disabled={!activeWorkflow}
                              draggable={Boolean(activeWorkflow)}
                              onDragStart={(e) => {
                                e.dataTransfer.setData('application/x-breefer-node', item.id);
                                e.dataTransfer.effectAllowed = 'copy';
                              }}
                              onClick={() => handleAddNode(item)}
                              title={item.description}
                            >
                              <span className="node-icon-badge">
                                <NodeIcon icon={item.icon} size={15} />
                              </span>
                              <span className="palette-item-text">
                                <span className="palette-item-name">{item.name}</span>
                                <span className="palette-item-cat">{item.category}</span>
                              </span>
                            </button>
                          ))}
                      </div>
                    );
                  })}
                </div>
              </div>
            </aside>

            {activeWorkflow ? (
              <section className="workspace-main">
                <div className="editor-toolbar">
                  <div className="toolbar-title">
                    <input
                      aria-label={t('workflow.untitled')}
                      className="input workflow-name-input"
                      value={activeWorkflow.name}
                      onChange={(e) =>
                        mutateGraph((prev) => ({ ...prev, name: e.target.value }), false)
                      }
                    />
                    <span className="workflow-meta">
                      v{activeWorkflow.version} ·{' '}
                      {t('workflow.nodeCount', { count: activeWorkflow.nodes.length })} ·{' '}
                      {t('workflow.edgeCount', { count: activeWorkflow.edges.length })}
                    </span>
                  </div>

                  <div className="toolbar-actions">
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
                  onDropNode={handleDropNode}
                  onAutoArrange={handleAutoArrange}
                  nodeStates={liveNodeStates}
                />

                <div className="execution-drawer">
                  <div className="panel-header">
                    <span>{t('execution.title')}</span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      {liveRun && (
                        <span className="mono execution-status">
                          {t('execution.status', { status: liveRun.status })} ·{' '}
                          {t('execution.correlationId', { id: liveRun.correlationId })}
                        </span>
                      )}
                      {running && activeRunId && (
                        <button
                          type="button"
                          className="btn btn-sm btn-danger"
                          onClick={() => void handleCancelLive()}
                        >
                          <Icon name="stop" size={12} />
                          {t('runs.cancelRun')}
                        </button>
                      )}
                    </div>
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
                          <div key={ne.id} className="execution-item">
                            <div className="execution-item-head">
                              <strong>{ne.nodeName}</strong>
                              <span className={`badge badge-${ne.status}`}>{ne.status}</span>
                              {ne.durationMs !== undefined && (
                                <span style={{ color: 'var(--text-muted)' }}>
                                  {t('common.ms', { value: ne.durationMs })}
                                </span>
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
              <div className="empty-hero">
                <span className="empty-hero-mark">
                  <NodeIcon icon="sparkles" size={28} />
                </span>
                <h2>{t('workflow.emptyHeroTitle')}</h2>
                <p>{t('workflow.emptyState')}</p>
                <div className="empty-actions">
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => void handleNewWorkflow()}
                  >
                    {t('workflow.new')}
                  </button>
                  <button type="button" className="btn" onClick={() => setActiveTab('templates')}>
                    {t('discover.browseTemplates')}
                  </button>
                  <button
                    type="button"
                    className="btn"
                    onClick={() => yamlFileInputRef.current?.click()}
                  >
                    {t('workflow.importYaml')}
                  </button>
                </div>
              </div>
            )}

            <aside className="inspector">
              {selectedNode && selectedNodeDef ? (
                <>
                  <div className={`inspector-head cat-${categorySlug(selectedNodeDef.category)}`}>
                    <span className="node-icon-badge">
                      <NodeIcon icon={selectedNodeDef.icon} size={16} />
                    </span>
                    <div className="inspector-head-text">
                      <span className="inspector-head-title">{t('inspector.title')}</span>
                      <span className="inspector-head-sub">{nodeTypeLabel(selectedNode.type)}</span>
                    </div>
                  </div>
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

                  <div className="field-group">
                    <label className="field-label" htmlFor="insp-timeout">
                      {t('inspector.timeoutMs')}
                    </label>
                    <input
                      id="insp-timeout"
                      type="number"
                      min={100}
                      max={600000}
                      className="input"
                      value={selectedNode.timeoutMs ?? 60000}
                      onChange={(e) => {
                        const timeoutMs = Math.min(
                          600000,
                          Math.max(100, Number(e.target.value) || 60000),
                        );
                        mutateGraph((prev) => ({
                          ...prev,
                          nodes: prev.nodes.map((n) =>
                            n.id === selectedNode.id ? { ...n, timeoutMs } : n,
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
                <>
                  <div className="inspector-head">
                    <div className="inspector-head-text">
                      <span className="inspector-head-title">{t('inspector.title')}</span>
                    </div>
                  </div>
                  <div className="inspector-empty">{t('inspector.empty')}</div>
                </>
              )}
            </aside>
          </div>
        )}

        <Suspense
          fallback={
            <div className="page-container">
              <LoadingState label={t('common.loading')} />
            </div>
          }
        >
          {activeTab === 'overview' && (
            <OverviewView
              apiOnline={apiOnline}
              onNavigate={(view) => setActiveTab(view)}
              onNewWorkflow={() => void handleNewWorkflow()}
            />
          )}

          {activeTab === 'library' && (
            <NodeLibraryView
              activeWorkflowName={activeWorkflow?.name ?? null}
              onInsertNode={handleAddNodeFromLibrary}
            />
          )}

          {activeTab === 'templates' && (
            <TemplatesView
              onCreated={(workflow) => {
                setWorkflows((prev) => [workflow, ...prev]);
                setActiveWorkflow(workflow);
                setSelectedNodeId(null);
                setUndoStack([]);
                setRedoStack([]);
                setActiveTab('editor');
              }}
            />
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

          {activeTab === 'providers' && (
            <ProvidersView
              onNavigate={(view) => setActiveTab(view)}
              onConfigureProvider={(credentialType) => {
                setCredentialPresetType(credentialType);
                setActiveTab('credentials');
              }}
              onChanged={() => {
                void refreshProviders(activeWorkflow?.id).catch(() => {});
              }}
            />
          )}

          {activeTab === 'credentials' && (
            <CredentialsView
              initialType={credentialPresetType}
              onChanged={() => {
                void api
                  .listCredentials()
                  .then((r) => setCredentials(r.items))
                  .catch(() => {});
              }}
            />
          )}

          {activeTab === 'policy' && (
            <PolicyView
              onPolicySaved={() => {
                void refreshProviders(activeWorkflow?.id).catch(() => {});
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

          {activeTab === 'mcp' && <McpView />}

          {activeTab === 'admin' && <AdminView onNavigate={(view) => setActiveTab(view)} />}
        </Suspense>
      </main>

      <CommandPalette
        open={paletteOpen}
        nodes={nodeCatalog}
        onClose={() => setPaletteOpen(false)}
        onNavigate={(view) => setActiveTab(view)}
        onAddNode={(nodeType) => {
          setActiveTab('editor');
          handleAddNode(nodeType);
        }}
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

      {appearanceOpen && (
        <Suspense fallback={null}>
          <AppearanceModal
            open={appearanceOpen}
            settings={uiSettings}
            theme={theme}
            onThemeChange={changeTheme}
            onChange={setUiSettings}
            onClose={() => setAppearanceOpen(false)}
          />
        </Suspense>
      )}
    </div>
  );
}
