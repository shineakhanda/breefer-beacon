import { useEffect, useState } from 'react';
import type { NodeCatalogItem } from '../api/types';
import { useI18n } from '../i18n/I18nContext';
import { NAV_ITEMS, type ViewId } from '../navigation';

interface CommandPaletteProps {
  open: boolean;
  nodes: NodeCatalogItem[];
  onClose: () => void;
  onAddNode: (nodeType: NodeCatalogItem) => void;
  onRunWorkflow: () => void;
  onDryRun: () => void;
  onSaveWorkflow: () => void;
  onNavigate?: (view: ViewId) => void;
}

export function CommandPalette(props: CommandPaletteProps) {
  const { t } = useI18n();
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!props.open) setQuery('');
  }, [props.open]);

  useEffect(() => {
    if (!props.open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') props.onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [props.open, props.onClose]);

  if (!props.open) return null;

  const q = query.trim().toLowerCase();
  const matchingNodes = props.nodes.filter(
    (node) =>
      !q ||
      node.name.toLowerCase().includes(q) ||
      node.category.toLowerCase().includes(q) ||
      node.description.toLowerCase().includes(q),
  );

  const actions = [
    { id: 'save', label: t('workflow.save'), run: props.onSaveWorkflow },
    { id: 'dry', label: t('workflow.dryRun'), run: props.onDryRun },
    { id: 'run', label: t('workflow.run'), run: props.onRunWorkflow },
  ].filter((action) => !q || action.label.toLowerCase().includes(q));

  const navActions = props.onNavigate
    ? NAV_ITEMS.filter((item) => {
        if (!q) return true;
        const label = t(item.labelKey).toLowerCase();
        return label.includes(q) || item.id.includes(q);
      })
    : [];

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={t('nav.commandPalette')}
      onClick={props.onClose}
    >
      <div className="modal-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="panel-header" style={{ padding: 8 }}>
          <input
            autoFocus
            type="text"
            className="input"
            aria-label={t('palette.searchPlaceholder')}
            placeholder={t('palette.searchPlaceholder')}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') props.onClose();
            }}
          />
        </div>
        <div className="scroll-section" style={{ maxHeight: 380 }}>
          {actions.map((action) => (
            <button
              key={action.id}
              type="button"
              className="list-item"
              onClick={() => {
                action.run();
                props.onClose();
              }}
            >
              <span style={{ fontWeight: 600 }}>{action.label}</span>
              <span style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>
                {t('workflow.editorGroup')}
              </span>
            </button>
          ))}
          {navActions.map((item) => (
            <button
              key={`nav-${item.id}`}
              type="button"
              className="list-item"
              onClick={() => {
                props.onNavigate?.(item.id);
                props.onClose();
              }}
            >
              <span style={{ fontWeight: 600 }}>{t(item.labelKey)}</span>
              <span style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>
                {t(item.subtitleKey)}
              </span>
            </button>
          ))}
          {matchingNodes.map((node) => (
            <button
              key={node.id}
              type="button"
              className="list-item"
              onClick={() => {
                props.onAddNode(node);
                props.onClose();
              }}
            >
              <span style={{ fontWeight: 600 }}>{node.name}</span>
              <span style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>
                {node.category} — {node.description}
              </span>
            </button>
          ))}
          {matchingNodes.length === 0 && actions.length === 0 && navActions.length === 0 && (
            <div style={{ padding: 12, color: 'var(--text-muted)', fontSize: 'var(--text-sm)' }}>
              {t('palette.noResults')}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
