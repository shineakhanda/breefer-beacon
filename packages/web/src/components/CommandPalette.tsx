import { useEffect, useMemo, useState, type KeyboardEvent } from 'react';
import type { NodeCatalogItem } from '../api/types';
import { useI18n } from '../i18n/I18nContext';
import { NAV_ITEMS, type ViewId } from '../navigation';
import { NodeIcon } from './NodeIcon';
import { Icon, type IconName } from './ui/Icon';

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

interface PaletteItem {
  id: string;
  group: 'actions' | 'navigation' | 'nodes';
  label: string;
  meta: string;
  icon?: IconName;
  nodeIcon?: string;
  keywords: string;
  run: () => void;
}

export function CommandPalette(props: CommandPaletteProps) {
  const { t } = useI18n();
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);

  useEffect(() => {
    if (!props.open) {
      setQuery('');
      setSelectedIndex(0);
    }
  }, [props.open]);

  const q = query.trim().toLowerCase();

  const groups = useMemo(() => {
    const actionItems: PaletteItem[] = (
      [
        {
          id: 'action-save',
          group: 'actions',
          label: t('workflow.save'),
          meta: t('workflow.editorGroup'),
          icon: 'save',
          keywords: 'save workflow persist',
          run: props.onSaveWorkflow,
        },
        {
          id: 'action-dry',
          group: 'actions',
          label: t('workflow.dryRun'),
          meta: t('workflow.editorGroup'),
          icon: 'activity',
          keywords: 'dry run test validate',
          run: props.onDryRun,
        },
        {
          id: 'action-run',
          group: 'actions',
          label: t('workflow.run'),
          meta: t('workflow.editorGroup'),
          icon: 'play',
          keywords: 'run execute workflow',
          run: props.onRunWorkflow,
        },
      ] satisfies PaletteItem[]
    ).filter((item) => !q || `${item.label} ${item.keywords}`.toLowerCase().includes(q));

    const navItems: PaletteItem[] = props.onNavigate
      ? NAV_ITEMS.filter((item) => {
          if (!q) return true;
          return `${t(item.labelKey)} ${t(item.subtitleKey)} ${item.id}`.toLowerCase().includes(q);
        }).map((item) => ({
          id: `nav-${item.id}`,
          group: 'navigation' as const,
          label: t(item.labelKey),
          meta: t(item.subtitleKey),
          icon: item.icon,
          keywords: item.id,
          run: () => props.onNavigate?.(item.id),
        }))
      : [];

    const nodeItems: PaletteItem[] = props.nodes
      .filter(
        (node) =>
          !q ||
          node.name.toLowerCase().includes(q) ||
          node.category.toLowerCase().includes(q) ||
          node.id.toLowerCase().includes(q) ||
          node.description.toLowerCase().includes(q),
      )
      .map((node) => ({
        id: `node-${node.id}`,
        group: 'nodes' as const,
        label: node.name,
        meta: `${node.category} · ${node.description}`,
        nodeIcon: node.icon,
        keywords: node.id,
        run: () => props.onAddNode(node),
      }));

    const results: Array<{ key: PaletteItem['group']; label: string; items: PaletteItem[] }> = [];
    if (actionItems.length > 0) {
      results.push({ key: 'actions', label: t('palette.groupActions'), items: actionItems });
    }
    if (navItems.length > 0) {
      results.push({ key: 'navigation', label: t('palette.groupNavigate'), items: navItems });
    }
    if (nodeItems.length > 0) {
      results.push({ key: 'nodes', label: t('palette.groupNodes'), items: nodeItems });
    }
    return results;
  }, [q, props, t]);

  const flatItems = useMemo(() => groups.flatMap((group) => group.items), [groups]);
  const totalResults = flatItems.length;

  useEffect(() => {
    setSelectedIndex(0);
  }, [q, props.open]);

  useEffect(() => {
    if (selectedIndex >= totalResults) {
      setSelectedIndex(Math.max(0, totalResults - 1));
    }
  }, [selectedIndex, totalResults]);

  if (!props.open) return null;

  const activeItem = flatItems[selectedIndex];

  const execute = (item: PaletteItem | undefined) => {
    if (!item) return;
    item.run();
    props.onClose();
  };

  const onDialogKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      props.onClose();
      return;
    }
    if (totalResults === 0) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setSelectedIndex((index) => (index + 1) % totalResults);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setSelectedIndex((index) => (index - 1 + totalResults) % totalResults);
    } else if (event.key === 'Home') {
      event.preventDefault();
      setSelectedIndex(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      setSelectedIndex(totalResults - 1);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      execute(activeItem);
    }
  };

  let runningIndex = -1;

  return (
    <div
      className="modal-backdrop command-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={t('nav.commandPalette')}
      onClick={props.onClose}
    >
      <div
        className="modal-dialog command-dialog"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={onDialogKeyDown}
      >
        <div className="command-search">
          <Icon name="search" size={16} />
          <input
            autoFocus
            type="text"
            className="command-input"
            role="combobox"
            aria-expanded="true"
            aria-controls="command-results"
            aria-autocomplete="list"
            aria-activedescendant={activeItem ? `command-option-${selectedIndex}` : undefined}
            aria-label={t('palette.placeholder')}
            placeholder={t('palette.placeholder')}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                props.onClose();
              }
            }}
          />
          <kbd className="kbd">Esc</kbd>
        </div>

        <div
          id="command-results"
          role="listbox"
          aria-label={t('nav.commandPalette')}
          className="command-results"
        >
          {totalResults === 0 ? (
            <div className="command-empty">
              <span className="command-empty-icon">
                <Icon name="search" size={18} />
              </span>
              <strong>{t('palette.noResults')}</strong>
            </div>
          ) : (
            groups.map((group) => (
              <div key={group.key} role="group" aria-label={group.label} className="command-group">
                <div className="command-group-label">{group.label}</div>
                {group.items.map((item) => {
                  runningIndex += 1;
                  const index = runningIndex;
                  const active = index === selectedIndex;
                  return (
                    <button
                      key={item.id}
                      id={`command-option-${index}`}
                      type="button"
                      role="option"
                      aria-selected={active}
                      className={`command-item${active ? ' active' : ''}`}
                      onMouseMove={() => {
                        if (!active) setSelectedIndex(index);
                      }}
                      onClick={() => execute(item)}
                    >
                      <span
                        className={`command-item-icon${item.nodeIcon ? ' command-node-icon' : ''}`}
                        aria-hidden="true"
                      >
                        {item.nodeIcon ? (
                          <NodeIcon icon={item.nodeIcon} size={15} />
                        ) : (
                          <Icon name={item.icon ?? 'zap'} size={15} />
                        )}
                      </span>
                      <span className="command-item-text">
                        <span className="command-item-label">{item.label}</span>
                        <span className="command-item-meta">{item.meta}</span>
                      </span>
                      <span className="command-item-enter" aria-hidden="true">
                        ↵
                      </span>
                    </button>
                  );
                })}
              </div>
            ))
          )}
        </div>

        <div className="command-footer">
          <span className="command-count">
            {t('palette.resultsCount', { count: totalResults })}
          </span>
          <div className="command-hints">
            <span>
              <kbd className="kbd">↑</kbd>
              <kbd className="kbd">↓</kbd> {t('palette.moveHint')}
            </span>
            <span>
              <kbd className="kbd">↵</kbd> {t('palette.selectHint')}
            </span>
            <span>
              <kbd className="kbd">Esc</kbd> {t('palette.closeHint')}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
