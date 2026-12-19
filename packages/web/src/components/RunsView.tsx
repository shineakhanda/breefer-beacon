import { useEffect, useState } from 'react';
import { api } from '../api/client';
import type { ExecutionRun } from '../api/types';
import { useI18n } from '../i18n/I18nContext';

interface RunsViewProps {
  onReplay: (workflowId: string, runId: string, nodeId: string) => void;
}

export function RunsView({ onReplay }: RunsViewProps) {
  const { t, formatDate, formatNumber, formatCurrency } = useI18n();
  const [runs, setRuns] = useState<ExecutionRun[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [statusFilter, setStatusFilter] = useState('');
  const [selectedRun, setSelectedRun] = useState<ExecutionRun | null>(null);
  const [error, setError] = useState<string | null>(null);
  const limit = 15;

  useEffect(() => {
    let active = true;
    api
      .listRuns({ limit, offset, ...(statusFilter ? { status: statusFilter } : {}) })
      .then((res) => {
        if (!active) return;
        setRuns(res.items);
        setTotal(res.total);
        setError(null);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load runs');
      });
    return () => {
      active = false;
    };
  }, [offset, statusFilter]);

  return (
    <div className="page-container">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <h2 style={{ margin: 0, fontSize: 'var(--text-lg)' }}>{t('runs.title')}</h2>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <label htmlFor="runs-status-filter" className="field-label">
            {t('runs.filterStatus')}
          </label>
          <select
            id="runs-status-filter"
            className="select"
            style={{ width: 160 }}
            value={statusFilter}
            onChange={(e) => {
              setOffset(0);
              setStatusFilter(e.target.value);
            }}
          >
            <option value="">{t('runs.allStatuses')}</option>
            <option value="completed">completed</option>
            <option value="failed">failed</option>
            <option value="dry_run">dry_run</option>
            <option value="running">running</option>
            <option value="cancelled">cancelled</option>
          </select>
        </div>
      </div>

      {error && <div className="error-inline">{error}</div>}

      <div className="card">
        {runs.length === 0 ? (
          <div style={{ color: 'var(--text-muted)' }}>{t('runs.empty')}</div>
        ) : (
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
                  onClick={() => setSelectedRun(run)}
                  style={{
                    cursor: 'pointer',
                    background: selectedRun?.id === run.id ? 'var(--accent-subtle)' : undefined,
                  }}
                >
                  <td>{run.workflowName}</td>
                  <td>
                    <span className={`badge badge-${run.status}`}>{run.status}</span>
                  </td>
                  <td className="mono">{run.mode}</td>
                  <td>
                    {run.durationMs !== undefined ? t('common.ms', { value: run.durationMs }) : '—'}
                  </td>
                  <td>{formatNumber(run.totalTokens)}</td>
                  <td>{formatCurrency(run.totalCostUsd)}</td>
                  <td>{formatDate(run.startedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 10 }}>
          <button
            type="button"
            className="btn btn-sm"
            disabled={offset === 0}
            onClick={() => setOffset((o) => Math.max(0, o - limit))}
          >
            {t('runs.prevPage')}
          </button>
          <button
            type="button"
            className="btn btn-sm"
            disabled={offset + limit >= total}
            onClick={() => setOffset((o) => o + limit)}
          >
            {t('runs.nextPage')}
          </button>
        </div>
      </div>

      {selectedRun && (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong>
              {selectedRun.workflowName} — <span className="mono">{selectedRun.correlationId}</span>
            </strong>
            <button type="button" className="btn btn-sm" onClick={() => setSelectedRun(null)}>
              {t('common.close')}
            </button>
          </div>
          {selectedRun.error && (
            <div className="error-inline">
              <div>{selectedRun.error.message}</div>
              <div>{t('execution.fixLabel', { hint: selectedRun.error.fixHint })}</div>
            </div>
          )}
          {selectedRun.nodeExecutions.map((ne) => (
            <div key={ne.id} className="card" style={{ padding: 10 }}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: 6,
                }}
              >
                <div>
                  <strong>{ne.nodeName}</strong>{' '}
                  <span className={`badge badge-${ne.status}`}>{ne.status}</span>{' '}
                  {ne.durationMs !== undefined && (
                    <span style={{ color: 'var(--text-muted)', fontSize: 'var(--text-xs)' }}>
                      {t('common.ms', { value: ne.durationMs })}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => onReplay(selectedRun.workflowId, selectedRun.id, ne.nodeId)}
                >
                  {t('runs.replayAction')}
                </button>
              </div>
              <pre className="pre-box">
                {JSON.stringify({ input: ne.input, output: ne.output, error: ne.error }, null, 2)}
              </pre>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
