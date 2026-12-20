import { useEffect, useMemo, useState } from 'react';
import type { WorkflowDefinition, WorkflowVersion } from '../api/types';
import { useI18n } from '../i18n/I18nContext';

interface VersionsModalProps {
  open: boolean;
  versions: WorkflowVersion[];
  current: WorkflowDefinition;
  onClose: () => void;
  onRollback: (version: number) => void;
}

function computeLineDiff(beforeText: string, afterText: string) {
  const beforeLines = beforeText.split('\n');
  const afterLines = afterText.split('\n');
  const maxLen = Math.max(beforeLines.length, afterLines.length);
  const diff: Array<{ type: 'same' | 'removed' | 'added'; text: string }> = [];

  for (let i = 0; i < maxLen; i += 1) {
    const b = beforeLines[i];
    const a = afterLines[i];
    if (b === a && b !== undefined) {
      diff.push({ type: 'same', text: `  ${b}` });
    } else {
      if (b !== undefined) diff.push({ type: 'removed', text: `- ${b}` });
      if (a !== undefined) diff.push({ type: 'added', text: `+ ${a}` });
    }
  }
  return diff;
}

export function VersionsModal({
  open,
  versions,
  current,
  onClose,
  onRollback,
}: VersionsModalProps) {
  const { t, formatDate } = useI18n();
  const [selectedVersion, setSelectedVersion] = useState<number | null>(
    versions[0]?.version ?? null,
  );

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const selectedObj = versions.find((v) => v.version === (selectedVersion ?? versions[0]?.version));

  const diffLines = useMemo(() => {
    if (!selectedObj) return [];
    const oldJson = JSON.stringify(
      { nodes: selectedObj.definition.nodes, edges: selectedObj.definition.edges },
      null,
      2,
    );
    const curJson = JSON.stringify({ nodes: current.nodes, edges: current.edges }, null, 2);
    return computeLineDiff(oldJson, curJson);
  }, [selectedObj, current]);

  if (!open) return null;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={t('versions.title')}
      onClick={onClose}
    >
      <div className="modal-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="panel-header">
          <span>{t('versions.title')}</span>
          <button type="button" className="btn btn-sm" onClick={onClose}>
            {t('common.close')}
          </button>
        </div>
        <div
          style={{
            padding: 12,
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
            overflowY: 'auto',
          }}
        >
          {versions.length === 0 ? (
            <div style={{ color: 'var(--text-muted)' }}>{t('versions.empty')}</div>
          ) : (
            <>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {versions.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    className={`btn btn-sm${selectedObj?.version === v.version ? ' btn-primary' : ''}`}
                    onClick={() => setSelectedVersion(v.version)}
                  >
                    v{v.version} ({formatDate(v.createdAt)})
                  </button>
                ))}
              </div>
              {selectedObj && (
                <>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                    }}
                  >
                    <span style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>
                      {t('versions.compareWith', { version: selectedObj.version })} —{' '}
                      {selectedObj.comment}
                    </span>
                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      onClick={() => onRollback(selectedObj.version)}
                    >
                      {t('versions.rollback', { version: selectedObj.version })}
                    </button>
                  </div>
                  <pre className="pre-box" style={{ maxHeight: 280 }}>
                    {diffLines.map((line, idx) => (
                      <div
                        key={idx}
                        style={{
                          color:
                            line.type === 'added'
                              ? 'var(--status-success)'
                              : line.type === 'removed'
                                ? 'var(--status-danger)'
                                : 'var(--text-secondary)',
                        }}
                      >
                        {line.text}
                      </div>
                    ))}
                  </pre>
                </>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
