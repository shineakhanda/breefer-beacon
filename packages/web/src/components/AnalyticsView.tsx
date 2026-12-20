import { useCallback, useEffect, useState } from 'react';
import { api } from '../api/client';
import type { AnalyticsCostsResponse } from '../api/types';
import { useI18n } from '../i18n/I18nContext';
import { formatDuration } from '../utils/format';
import { Icon } from './ui/Icon';
import { EmptyState, LoadingState, PageHeader, StatCard } from './ui/Primitives';

export function AnalyticsView() {
  const { t, formatNumber, formatCurrency } = useI18n();
  const [data, setData] = useState<AnalyticsCostsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getAnalyticsCosts();
      if (res && Array.isArray(res.byWorkflow) && Array.isArray(res.byModel)) {
        setData(res);
      } else {
        setData({
          totalRunsSampled: 0,
          totalTokens: 0,
          totalCostUsd: 0,
          byWorkflow: [],
          byModel: [],
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('analytics.loadError'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  const byWorkflow = [...(data?.byWorkflow ?? [])].sort((a, b) => b.costUsd - a.costUsd);
  const byModel = [...(data?.byModel ?? [])].sort((a, b) => b.costUsd - a.costUsd);
  const maxWorkflowTokens = Math.max(1, ...byWorkflow.map((row) => row.tokens));
  const maxModelTokens = Math.max(1, ...byModel.map((row) => row.tokens));
  const avgCostPerRun =
    data && data.totalRunsSampled > 0 ? data.totalCostUsd / data.totalRunsSampled : 0;
  const avgTokensPerRun =
    data && data.totalRunsSampled > 0 ? data.totalTokens / data.totalRunsSampled : 0;

  return (
    <div className="page-container">
      <PageHeader
        eyebrow={t('analytics.eyebrow')}
        title={t('analytics.title')}
        description={t('analytics.description')}
        actions={
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => void load()}
            disabled={loading}
          >
            <Icon name="refresh" size={13} />
            {t('common.refresh')}
          </button>
        }
      />

      {error && <div className="error-inline">{error}</div>}

      {loading && !data ? (
        <div className="card">
          <LoadingState label={t('common.loading')} />
        </div>
      ) : !data ? null : (
        <>
          <div className="stat-grid">
            <StatCard
              label={t('analytics.totalRuns')}
              value={formatNumber(data.totalRunsSampled)}
              hint={t('analytics.sampleHint', { count: data.totalRunsSampled })}
              icon="history"
            />
            <StatCard
              label={t('analytics.totalTokens')}
              value={formatNumber(data.totalTokens)}
              hint={t('analytics.avgTokens', { value: formatNumber(Math.round(avgTokensPerRun)) })}
              icon="activity"
            />
            <StatCard
              label={t('analytics.totalCost')}
              value={formatCurrency(data.totalCostUsd)}
              hint={t('analytics.avgCost', { value: formatCurrency(avgCostPerRun) })}
              icon="zap"
            />
            <StatCard
              label={t('analytics.workflowsTracked')}
              value={data.byWorkflow.length}
              icon="workflow"
            />
            <StatCard
              label={t('analytics.modelsTracked')}
              value={data.byModel.length}
              icon="providers"
            />
          </div>

          {data.byWorkflow.length === 0 && data.byModel.length === 0 ? (
            <div className="card">
              <EmptyState
                icon="analytics"
                title={t('analytics.noDataTitle')}
                description={t('analytics.empty')}
              />
            </div>
          ) : (
            <>
              <section className="card">
                <div className="card-header">
                  <div>
                    <h2 className="card-title">{t('analytics.byWorkflow')}</h2>
                    <p className="card-subtitle">{t('analytics.byWorkflowHint')}</p>
                  </div>
                </div>
                <div className="stack" style={{ gap: 10 }}>
                  {byWorkflow.map((row) => (
                    <div key={row.workflowId} className="bar-row">
                      <div className="bar-row-head">
                        <span className="bar-row-label">{row.workflowName}</span>
                        <span className="bar-row-value">
                          {formatNumber(row.runs)} runs · {formatNumber(row.tokens)} tok ·{' '}
                          {formatCurrency(row.costUsd)} · {formatDuration(row.avgDurationMs)} avg
                        </span>
                      </div>
                      <div className="bar-track">
                        <div
                          className="bar-fill"
                          style={{
                            width: `${Math.max(3, Math.round((row.tokens / maxWorkflowTokens) * 100))}%`,
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              <section className="card">
                <div className="card-header">
                  <div>
                    <h2 className="card-title">{t('analytics.byModel')}</h2>
                    <p className="card-subtitle">{t('analytics.byModelHint')}</p>
                  </div>
                </div>
                {byModel.length === 0 ? (
                  <EmptyState
                    title={t('analytics.noModelsTitle')}
                    description={t('analytics.empty')}
                  />
                ) : (
                  <>
                    <div className="stack" style={{ gap: 10 }}>
                      {byModel.map((row) => (
                        <div key={`${row.provider}/${row.model}`} className="bar-row">
                          <div className="bar-row-head">
                            <span className="bar-row-label mono">
                              {row.provider}/{row.model}
                            </span>
                            <span className="bar-row-value">
                              {formatNumber(row.calls)} calls · {formatNumber(row.tokens)} tok ·{' '}
                              {formatCurrency(row.costUsd)} · {formatDuration(row.avgLatencyMs)}
                            </span>
                          </div>
                          <div className="bar-track">
                            <div
                              className="bar-fill info"
                              style={{
                                width: `${Math.max(3, Math.round((row.tokens / maxModelTokens) * 100))}%`,
                              }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                    <div className="table-wrap" style={{ marginTop: 14 }}>
                      <table className="table">
                        <thead>
                          <tr>
                            <th>{t('policy.provider')}</th>
                            <th>{t('policy.model')}</th>
                            <th>{t('analytics.calls')}</th>
                            <th>{t('runs.colTokens')}</th>
                            <th>{t('runs.colCost')}</th>
                            <th>{t('runs.colDuration')}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {byModel.map((row) => (
                            <tr key={`table-${row.provider}/${row.model}`}>
                              <td className="mono">{row.provider}</td>
                              <td className="mono">{row.model}</td>
                              <td>{formatNumber(row.calls)}</td>
                              <td>{formatNumber(row.tokens)}</td>
                              <td>{formatCurrency(row.costUsd)}</td>
                              <td>{formatDuration(row.avgLatencyMs)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </section>
            </>
          )}
        </>
      )}
    </div>
  );
}
