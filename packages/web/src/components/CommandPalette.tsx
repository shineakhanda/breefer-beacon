import { useEffect, useState } from 'react';
import type { NodeCatalogItem } from '../api/types';
import { useI18n } from '../i18n/I18nContext';

interface CommandPaletteProps {
  open: boolean;
  nodes: NodeCatalogItem[];
  onClose: () => void;
  onAddNode: (nodeType: NodeCatalogItem) => void;
  onRunWorkflow: () => void;
  onDryRun: () => void;
  onSaveWorkflow: () => void;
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
    (n) =>
      n.name.toLowerCase().includes(q) ||
      n.category.toLowerCase().includes(q) ||
      n.description.toLowerCase().includes(q),
  );

  const actions = [
    { id: 'save', label: t('workflow.save'), run: props.onSaveWorkflow },
    { id: 'dry', label: t('workflow.dryRun'), run: props.onDryRun },
    { id: 'run', label: t('workflow.run'), run: props.onRunWorkflow },
  ].filter((a) => a.label.toLowerCase().includes(q));

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={t('nav.commandPalette')}
      onClick={props.onClose}
    >
      <div className="modal-dialog" onClick={(e) => e.stopPropagation()}>
        <div style={{ padding: 12, borderBottom: '1px solid var(--border-subtle)' }}>
          <input
            autoFocus
            type="text"
            className="input"
            placeholder={t('palette.searchPlaceholder')}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') props.onClose();
            }}
          />
        </div>
        <div className="scroll-section" style={{ maxHeight: 340 }}>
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
          {actions.map((act) => (
            <button
              key={act.id}
              type="button"
              className="list-item"
              onClick={() => {
                act.run();
                props.onClose();
              }}
            >
              <span style={{ fontWeight: 600 }}>{act.label}</span>
            </button>
          ))}
          {matchingNodes.length === 0 && actions.length === 0 && (
            <div style={{ padding: 12, color: 'var(--text-muted)', fontSize: 'var(--text-sm)' }}>
              {t('palette.noResults')}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
