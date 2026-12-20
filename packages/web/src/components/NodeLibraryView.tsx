import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import { api } from '../api/client';
import type { NodeCatalogItem } from '../api/types';
import { useI18n } from '../i18n/I18nContext';
import { CATEGORY_ORDER, categorySlug } from '../utils/category';
import { NodeIcon } from './NodeIcon';
import { Icon } from './ui/Icon';
import { EmptyState, PageHeader, Skeleton, SkeletonRows } from './ui/Primitives';

interface NodeLibraryViewProps {
  activeWorkflowName: string | null;
  onInsertNode: (node: NodeCatalogItem) => void;
}

function formatDefault(value: unknown): string {
  if (value === undefined) return '—';
  if (typeof value === 'string') return value;
  const json = JSON.stringify(value);
  return json.length > 120 ? `${json.slice(0, 117)}...` : json;
}

export function NodeLibraryView({ activeWorkflowName, onInsertNode }: NodeLibraryViewProps) {
  const { t } = useI18n();
  const [nodes, setNodes] = useState<NodeCatalogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      event.preventDefault();
      searchRef.current?.focus();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getNodes();
      if (res && Array.isArray(res.items)) {
        setNodes(res.items);
        setSelectedId((prev) =>
          prev && res.items.some((item) => item.id === prev) ? prev : (res.items[0]?.id ?? null),
        );
      } else {
        setNodes([]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('library.loadError'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const node of nodes) counts.set(node.category, (counts.get(node.category) ?? 0) + 1);
    const ordered = [
      ...CATEGORY_ORDER.filter((entry) => counts.has(entry)),
      ...Array.from(counts.keys())
        .filter((entry) => !CATEGORY_ORDER.includes(entry))
        .sort(),
    ];
    return ordered.map((entry) => ({ name: entry, count: counts.get(entry) ?? 0 }));
  }, [nodes]);

  const q = query.trim().toLowerCase();
  const filtered = useMemo(() => {
    return nodes
      .filter((node) => category === 'all' || node.category === category)
      .filter(
        (node) =>
          !q ||
          node.name.toLowerCase().includes(q) ||
          node.id.toLowerCase().includes(q) ||
          node.description.toLowerCase().includes(q) ||
          node.category.toLowerCase().includes(q),
      )
      .sort((a, b) => {
        const orderA = CATEGORY_ORDER.indexOf(a.category);
        const orderB = CATEGORY_ORDER.indexOf(b.category);
        const aIndex = orderA === -1 ? CATEGORY_ORDER.length : orderA;
        const bIndex = orderB === -1 ? CATEGORY_ORDER.length : orderB;
        if (aIndex !== bIndex) return aIndex - bIndex;
        return a.name.localeCompare(b.name);
      });
  }, [nodes, category, q]);

  const selected = useMemo(() => {
    const inFiltered = filtered.find((node) => node.id === selectedId);
    if (inFiltered) return inFiltered;
    if (filtered.length > 0) return filtered[0]!;
    return nodes.find((node) => node.id === selectedId) ?? null;
  }, [filtered, nodes, selectedId]);

  const builtInCount = nodes.filter((node) => !node.custom).length;
  const customCount = nodes.length - builtInCount;

  const handleSearchKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      setQuery('');
      return;
    }
    if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && filtered.length > 0) {
      event.preventDefault();
      const currentIndex = selected ? filtered.findIndex((node) => node.id === selected.id) : -1;
      const nextIndex =
        event.key === 'ArrowDown'
          ? Math.min(filtered.length - 1, currentIndex + 1)
          : Math.max(0, currentIndex - 1);
      const next = filtered[nextIndex];
      if (next) setSelectedId(next.id);
      return;
    }
    if (event.key === 'Enter' && selected) {
      event.preventDefault();
      onInsertNode(selected);
    }
  };

  const copyText = async (key: string, text: string) => {
    setError(null);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1600);
    } catch {
      setError(t('library.copyFailed'));
    }
  };

  return (
    <div className="page-container">
      <PageHeader
        eyebrow={t('library.eyebrow')}
        title={t('library.title')}
        description={t('library.description')}
        actions={
          <>
            <span className="stat-pill">{t('library.nodeCount', { count: nodes.length })}</span>
            <span className="stat-pill">{t('library.builtInCount', { count: builtInCount })}</span>
            <span className="stat-pill">{t('library.customCount', { count: customCount })}</span>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => void load()}
              disabled={loading}
            >
              <Icon name="refresh" size={13} />
              {t('common.refresh')}
            </button>
          </>
        }
      />

      {error && nodes.length > 0 && <div className="error-inline">{error}</div>}

      {loading && nodes.length === 0 ? (
        <div className="library-layout" role="status" aria-live="polite">
          <span className="sr-only">{t('common.loading')}</span>
          <section className="card library-sidebar">
            <Skeleton width="100%" height={28} radius="5px" />
            <div className="filter-row" style={{ marginTop: 8 }}>
              <Skeleton width={44} height={20} radius="999px" />
              <Skeleton width={74} height={20} radius="999px" />
              <Skeleton width={58} height={20} radius="999px" />
            </div>
            <div className="library-list">
              {Array.from({ length: 5 }).map((_, index) => (
                <div key={index} className="library-node-item skeleton-node">
                  <Skeleton width={28} height={28} radius="7px" />
                  <span className="library-node-text">
                    <Skeleton width="48%" height={12} />
                    <Skeleton width="92%" height={10} />
                    <Skeleton width="64%" height={10} />
                  </span>
                </div>
              ))}
            </div>
          </section>
          <section className="card library-detail">
            <div className="library-detail-head">
              <Skeleton width={40} height={40} radius="8px" />
              <div className="library-detail-title">
                <Skeleton width={180} height={16} />
                <Skeleton width={110} height={10} />
              </div>
            </div>
            <Skeleton width="86%" height={11} />
            <Skeleton width="64%" height={11} />
            <div className="library-section-grid">
              <div className="library-info-card">
                <Skeleton width="38%" height={11} />
                <SkeletonRows rows={2} />
              </div>
              <div className="library-info-card">
                <Skeleton width="44%" height={11} />
                <SkeletonRows rows={2} />
              </div>
            </div>
            <SkeletonRows rows={4} />
          </section>
        </div>
      ) : nodes.length === 0 ? (
        <EmptyState
          icon="library"
          title={t('library.emptyTitle')}
          description={error ?? t('library.emptyHint')}
          action={
            <button type="button" className="btn btn-sm" onClick={() => void load()}>
              <Icon name="refresh" size={13} />
              {t('common.refresh')}
            </button>
          }
        />
      ) : (
        <div className="library-layout">
          <section className="card library-sidebar" aria-label={t('library.listTitle')}>
            <div className="mini-search" style={{ padding: 0 }}>
              <Icon name="search" size={13} />
              <input
                ref={searchRef}
                className="input"
                aria-label={t('library.searchPlaceholder')}
                placeholder={t('library.searchPlaceholder')}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={handleSearchKeyDown}
              />
            </div>
            <span className="meta-text">{t('library.keyboardHint')}</span>
            <div className="filter-row" style={{ marginTop: 8 }}>
              <button
                type="button"
                className={`filter-chip${category === 'all' ? ' active' : ''}`}
                onClick={() => setCategory('all')}
              >
                {t('library.allCategories')} <span>{nodes.length}</span>
              </button>
              {categories.map((entry) => (
                <button
                  key={entry.name}
                  type="button"
                  className={`filter-chip${category === entry.name ? ' active' : ''}`}
                  onClick={() => setCategory(entry.name)}
                >
                  {entry.name} <span>{entry.count}</span>
                </button>
              ))}
            </div>

            <div className="library-list">
              {filtered.length === 0 ? (
                <EmptyState
                  title={t('library.noResultsTitle')}
                  description={t('library.noResultsHint')}
                  action={
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => {
                        setQuery('');
                        setCategory('all');
                      }}
                    >
                      {t('library.clearFilters')}
                    </button>
                  }
                />
              ) : (
                filtered.map((node) => {
                  const active = selected?.id === node.id;
                  return (
                    <button
                      key={node.id}
                      type="button"
                      className={`library-node-item cat-${categorySlug(node.category)}${
                        active ? ' active' : ''
                      }`}
                      aria-pressed={active}
                      onClick={() => setSelectedId(node.id)}
                    >
                      <span className="node-icon-badge">
                        <NodeIcon icon={node.icon} size={15} />
                      </span>
                      <span className="library-node-text">
                        <span className="library-node-name">
                          {node.name}
                          {node.custom && <span className="chip">{t('library.custom')}</span>}
                        </span>
                        <span className="library-node-desc">{node.description}</span>
                        <span className="library-node-meta">
                          {node.category} · {node.id}
                        </span>
                      </span>
                    </button>
                  );
                })
              )}
            </div>
            <div className="meta-text" style={{ paddingTop: 8 }}>
              {t('library.nodesFound', { count: filtered.length })}
            </div>
          </section>

          <section
            className="card library-detail"
            aria-label={t('library.detailsTitle')}
            aria-live="polite"
          >
            {!selected ? (
              <EmptyState
                icon="library"
                title={t('library.selectTitle')}
                description={t('library.selectHint')}
              />
            ) : (
              <>
                <div className="library-detail-head">
                  <span
                    className={`node-icon-badge library-detail-icon cat-${categorySlug(selected.category)}`}
                  >
                    <NodeIcon icon={selected.icon} size={20} />
                  </span>
                  <div className="library-detail-title">
                    <div className="tag-row">
                      <h2>{selected.name}</h2>
                      <span className="chip">{selected.category}</span>
                      <span className="chip">v{selected.version}</span>
                      {selected.custom && <span className="chip">{t('library.custom')}</span>}
                    </div>
                    <span className="mono meta-text">{selected.id}</span>
                  </div>
                </div>

                <p className="library-detail-desc">{selected.description}</p>

                <div className="library-actions">
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={() => onInsertNode(selected)}
                  >
                    <Icon name="plus" size={13} />
                    {t('library.insert')}
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => void copyText('type', selected.id)}
                  >
                    <Icon name="copy" size={12} />
                    {copiedKey === 'type' ? t('library.copiedType') : t('library.copyType')}
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => void copyText('json', JSON.stringify(selected, null, 2))}
                  >
                    <Icon name="copy" size={12} />
                    {copiedKey === 'json' ? t('library.copiedJson') : t('library.copyJson')}
                  </button>
                </div>
                <p className="field-help">
                  {activeWorkflowName
                    ? t('library.targetWorkflow', { name: activeWorkflowName })
                    : t('library.targetNewWorkflow')}
                </p>

                <div className="library-section-grid">
                  <div className="library-info-card">
                    <h3>{t('library.inputs')}</h3>
                    {selected.inputs.length === 0 ? (
                      <span className="field-help">{t('library.noInputs')}</span>
                    ) : (
                      selected.inputs.map((port) => (
                        <div key={port.name} className="detail-row">
                          <dt className="mono">{port.name}</dt>
                          <dd>
                            {port.type}
                            {port.description ? ` · ${port.description}` : ''}
                          </dd>
                        </div>
                      ))
                    )}
                  </div>
                  <div className="library-info-card">
                    <h3>{t('library.outputs')}</h3>
                    {selected.outputs.length === 0 ? (
                      <span className="field-help">{t('library.noOutputs')}</span>
                    ) : (
                      selected.outputs.map((port) => (
                        <div key={port.name} className="detail-row">
                          <dt className="mono">{port.name}</dt>
                          <dd>
                            {port.type}
                            {port.description ? ` · ${port.description}` : ''}
                          </dd>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                <div className="library-block">
                  <h3>
                    {t('library.parameters')}{' '}
                    <span className="panel-count">{selected.parameters.length}</span>
                  </h3>
                  {selected.parameters.length === 0 ? (
                    <span className="field-help">{t('library.noParameters')}</span>
                  ) : (
                    <div className="library-param-list">
                      {selected.parameters.map((parameter) => (
                        <div key={parameter.name} className="library-param">
                          <div className="library-param-head">
                            <span className="library-param-label">{parameter.label}</span>
                            <span className="mono meta-text">{parameter.name}</span>
                            <span className="chip">{parameter.type}</span>
                            <span className={`chip${parameter.required ? ' required' : ''}`}>
                              {parameter.required ? t('library.required') : t('library.optional')}
                            </span>
                          </div>
                          <div className="library-param-meta">
                            <span>
                              {t('library.defaultValue')}:{' '}
                              <code>{formatDefault(parameter.defaultValue)}</code>
                            </span>
                            {(parameter.ui?.helpText ?? parameter.ui?.placeholder) && (
                              <span>{parameter.ui?.helpText ?? parameter.ui?.placeholder}</span>
                            )}
                            {parameter.options && parameter.options.length > 0 && (
                              <span>
                                {t('library.options')}:{' '}
                                {parameter.options.map((option) => option.value).join(', ')}
                              </span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {selected.credentials.length > 0 && (
                  <div className="library-block">
                    <h3>{t('library.credentials')}</h3>
                    <div className="tag-row">
                      {selected.credentials.map((credential) => (
                        <span key={credential.type} className="chip mono">
                          {credential.type}
                          {credential.required ? ` · ${t('library.required')}` : ''}
                        </span>
                      ))}
                    </div>
                    {selected.credentials.map((credential) => (
                      <span key={`desc-${credential.type}`} className="field-help">
                        {credential.type}: {credential.description ?? t('library.credentialHint')}
                      </span>
                    ))}
                  </div>
                )}

                <div className="library-block">
                  <h3>{t('library.examples')}</h3>
                  {(selected.examples ?? []).length === 0 ? (
                    <span className="field-help">{t('library.noExamples')}</span>
                  ) : (
                    <div className="library-examples">
                      {(selected.examples ?? []).map((example) => (
                        <div key={example.name} className="library-example">
                          <strong>{example.name}</strong>
                          <span className="field-help">
                            {example.description ??
                              t('library.exampleNodes', { count: example.workflow.nodes.length })}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
