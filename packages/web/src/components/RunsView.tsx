import { useCallback, useEffect, useState } from 'react';
import { api } from '../api/client';
import type { ExecutionRun } from '../api/types';
import { useI18n } from '../i18n/I18nContext';
import { formatDuration } from '../utils/format';
import { Icon } from './ui/Icon';
import { EmptyState, LoadingState, PageHeader } from './ui/Primitives';

interface RunsViewProps {
  onReplay: (workflowId: string, runId: string, nodeId: string) => void;
}

const STATUS_OPTIONS = ['completed', 'failed', 'dry_run', 'running', 'cancelled', 'pending'];

export function RunsView({ onReplay }: RunsViewProps) {
  const { t, formatDate, formatNumber, formatCurrency } = useI18n();
  const [runs, setRuns] = useState<ExecutionRun[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [statusFilter, setStatusFilter] = useState('');
  const [workflowFilter, setWorkflowFilter] = useState('');
  const [workflows, setWorkflows] = useState<Array<{ id: string; name: string }>>([]);
  const [selectedRun, setSelectedRun] = useState<ExecutionRun | null>(null);
  const [expandedNodeId, setExpandedNodeId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [runMessage, setRunMessage] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const limit = 15;

  const loadRuns = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.listRuns({
        limit,
        offset,
        ...(statusFilter ? { status: statusFilter } : {}),
        ...(workflowFilter ? { workflowId: workflowFilter } : {}),
      });
      if (res && Array.isArray(res.items)) {
        setRuns(res.items);
        setTotal(typeof res.total === 'number' ? res.total : res.items.length);
      } else {
        setRuns([]);
        setTotal(0);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('runs.loadError'));
    } finally {
      setLoading(false);
    }
  }, [offset, statusFilter, workflowFilter, t]);

  useEffect(() => {
    void loadRuns();
  }, [loadRuns]);

  useEffect(() => {
    let active = true;
    api
      .listWorkflows(100, 0)
      .then((res) => {
        if (active && res && Array.isArray(res.items)) {
          setWorkflows(res.items.map((wf) => ({ id: wf.id, name: wf.name })));
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const handleSelectRun = (run: ExecutionRun) => {
    setSelectedRun(run);
    setExpandedNodeId(null);
    setRunMessage(null);
  };

  const handleCancel = async () => {
    if (!selectedRun) return;
    setCancelling(true);
    setRunMessage(null);
    try {
      const res = await api.cancelRun(selectedRun.id);
      setRunMessage(
        res.cancelled ? t('runs.cancelRequested') : (res.reason ?? t('runs.cancelUnavailable')),
      );
      const updated = await api.getRun(selectedRun.id).catch(() => null);
      if (updated) setSelectedRun(updated);
      await loadRuns();
    } catch (err) {
      setRunMessage(err instanceof Error ? err.message : t('runs.cancelFailed'));
    } finally {
      setCancelling(false);
    }
  };

  const rangeStart = total === 0 ? 0 : offset + 1;
  const rangeEnd = Math.min(offset + limit, total);

  return (
    <div className="page-container">
      <PageHeader
        eyebrow={t('runs.eyebrow')}
        title={t('runs.title')}
        description={t('runs.description')}
        actions={
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => void loadRuns()}
            disabled={loading}
          >
            <Icon name="refresh" size={13} />
            {t('common.refresh')}
          </button>
        }
      />

      {error && <div className="error-inline">{error}</div>}

      <div className={`runs-layout${selectedRun ? ' with-inspector' : ''}`}>
        <section className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">{t('runs.listTitle')}</h2>
              <p className="card-subtitle">
                {t('runs.showing', { start: rangeStart, end: rangeEnd, total })}
              </p>
            </div>
            <div className="filter-row">
              <label htmlFor="runs-status-filter" className="sr-only">
                {t('runs.filterStatus')}
              </label>
              <select
                id="runs-status-filter"
                className="select"
                style={{ width: 130 }}
                value={statusFilter}
                onChange={(e) => {
                  setOffset(0);
                  setStatusFilter(e.target.value);
                }}
              >
                <option value="">{t('runs.allStatuses')}</option>
                {STATUS_OPTIONS.map((status) => (
                  <option key={status} value={status}>
                    {status}
                  </option>
                ))}
              </select>
              <label htmlFor="runs-workflow-filter" className="sr-only">
                {t('runs.filterWorkflow')}
              </label>
              <select
                id="runs-workflow-filter"
                className="select"
                style={{ width: 160 }}
                value={workflowFilter}
                onChange={(e) => {
                  setOffset(0);
                  setWorkflowFilter(e.target.value);
                }}
              >
                <option value="">{t('runs.allWorkflows')}</option>
                {workflows.map((workflow) => (
                  <option key={workflow.id} value={workflow.id}>
                    {workflow.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {loading && runs.length === 0 ? (
            <LoadingState label={t('common.loading')} />
          ) : runs.length === 0 ? (
            <EmptyState icon="history" title={t('runs.emptyTitle')} description={t('runs.empty')} />
          ) : (
            <>
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>{t('runs.colWorkflow')}</th>
                      <th>{t('runs.colStatus')}</th>
                      <th>{t('runs.colMode')}</th>
                      <th>{t('runs.colDuration')}</th>
                      <th>{t('runs.colTokens')}</th>
                      <th>{t('runs.colCost')}</th>
                      <th>{t('runs.colStarted')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {runs.map((run) => (
                      <tr
                        key={run.id}
                        className={`clickable${selectedRun?.id === run.id ? ' selected' : ''}`}
                        onClick={() => handleSelectRun(run)}
                      >
                        <td style={{ fontWeight: 500 }}>{run.workflowName}</td>
                        <td>
                          <span className={`badge badge-${run.status}`}>{run.status}</span>
                        </td>
                        <td className="mono">{run.mode}</td>
                        <td>{formatDuration(run.durationMs)}</td>
                        <td>{formatNumber(run.totalTokens)}</td>
                        <td>{formatCurrency(run.totalCostUsd)}</td>
                        <td>{formatDate(run.startedAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="pagination">
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={offset === 0}
                  onClick={() => setOffset((value) => Math.max(0, value - limit))}
                >
                  {t('runs.prevPage')}
                </button>
                <span className="meta-text">
                  {offset + 1}–{Math.min(offset + limit, total)} / {total}
                </span>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={offset + limit >= total}
                  onClick={() => setOffset((value) => value + limit)}
                >
                  {t('runs.nextPage')}
                </button>
              </div>
            </>
          )}
        </section>

        {selectedRun && (
          <aside className="run-inspector" aria-label={t('runs.inspectorTitle')}>
            <div className="run-inspector-head">
              <div style={{ minWidth: 0 }}>
                <h3>{selectedRun.workflowName}</h3>
                <span className="run-row-meta mono">{selectedRun.correlationId}</span>
              </div>
              <button
                type="button"
                className="btn btn-sm btn-ghost icon-btn"
                aria-label={t('common.close')}
                title={t('common.close')}
                onClick={() => setSelectedRun(null)}
              >
                <Icon name="close" size={13} />
              </button>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <span className={`badge badge-${selectedRun.status}`}>{selectedRun.status}</span>
              <span className="chip">{selectedRun.mode}</span>
              <span className="chip">v{selectedRun.workflowVersion}</span>
              {(selectedRun.status === 'running' || selectedRun.status === 'pending') && (
                <button
                  type="button"
                  className="btn btn-sm btn-danger"
                  disabled={cancelling}
                  onClick={() => void handleCancel()}
                >
                  <Icon name="stop" size={12} />
                  {cancelling ? t('runs.cancelling') : t('runs.cancelRun')}
                </button>
              )}
            </div>

            {runMessage && <div className="notice-inline">{runMessage}</div>}

            <div className="run-summary-grid">
              <div className="run-summary-cell">
                <span>{t('runs.colDuration')}</span>
                <span>{formatDuration(selectedRun.durationMs)}</span>
              </div>
              <div className="run-summary-cell">
                <span>{t('runs.colTokens')}</span>
                <span>{formatNumber(selectedRun.totalTokens)}</span>
              </div>
              <div className="run-summary-cell">
                <span>{t('runs.colCost')}</span>
                <span>{formatCurrency(selectedRun.totalCostUsd)}</span>
              </div>
              <div className="run-summary-cell">
                <span>{t('runs.colStarted')}</span>
                <span>{formatDate(selectedRun.startedAt)}</span>
              </div>
            </div>

            {selectedRun.error && (
              <div className="error-inline">
                <div>{selectedRun.error.message}</div>
                <div>{t('execution.fixLabel', { hint: selectedRun.error.fixHint })}</div>
              </div>
            )}

            <div>
              <div className="card-subtitle" style={{ marginBottom: 6 }}>
                {t('runs.nodeTimeline', { count: selectedRun.nodeExecutions.length })}
              </div>
              {selectedRun.nodeExecutions.length === 0 ? (
                <div className="field-help">{t('runs.noNodeExecutions')}</div>
              ) : (
                <div className="timeline">
                  {selectedRun.nodeExecutions.map((ne) => {
                    const expanded = expandedNodeId === ne.id;
                    return (
                      <div key={ne.id} className="timeline-item">
                        <div className="timeline-head">
                          <div className="timeline-title">
                            <span className="timeline-dot" data-status={ne.status} />
                            <span style={{ fontWeight: 500 }}>{ne.nodeName}</span>
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                            <span className={`badge badge-${ne.status}`}>{ne.status}</span>
                            {ne.durationMs !== undefined && (
                              <span className="meta-text">{formatDuration(ne.durationMs)}</span>
                            )}
                          </div>
                        </div>
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 4,
                            flexWrap: 'wrap',
                          }}
                        >
                          <button
                            type="button"
                            className="btn btn-sm btn-ghost"
                            onClick={() => setExpandedNodeId(expanded ? null : ne.id)}
                          >
                            {expanded ? t('runs.hideData') : t('runs.inspectData')}
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() =>
                              onReplay(selectedRun.workflowId, selectedRun.id, ne.nodeId)
                            }
                          >
                            {t('runs.replayAction')}
                          </button>
                          {ne.tokenUsage && (
                            <span className="meta-text">
                              {formatNumber(ne.tokenUsage.totalTokens)} tok
                              {ne.costUsd !== undefined ? ` · ${formatCurrency(ne.costUsd)}` : ''}
                            </span>
                          )}
                        </div>
                        {ne.error && (
                          <div className="error-inline">
                            <div>{ne.error.message}</div>
                            <div>{t('execution.fixLabel', { hint: ne.error.fixHint })}</div>
                          </div>
                        )}
                        {expanded && (
                          <div className="stack" style={{ gap: 6 }}>
                            <div>
                              <div className="field-label">{t('runs.inputLabel')}</div>
                              <pre className="pre-box">
                                {JSON.stringify(ne.input ?? null, null, 2)}
                              </pre>
                            </div>
                            <div>
                              <div className="field-label">{t('runs.outputLabel')}</div>
                              <pre className="pre-box">
                                {JSON.stringify(ne.error ?? ne.output ?? null, null, 2)}
                              </pre>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
