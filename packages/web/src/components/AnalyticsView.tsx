import { useEffect, useState } from 'react';
import { api } from '../api/client';
import type { AnalyticsCostsResponse } from '../api/types';
import { useI18n } from '../i18n/I18nContext';

export function AnalyticsView() {
  const { t, formatNumber, formatCurrency } = useI18n();
  const [data, setData] = useState<AnalyticsCostsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .getAnalyticsCosts()
      .then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load analytics'));
  }, []);

  if (error) {
    return (
      <div className="page-container">
        <div className="error-inline">{error}</div>
      </div>
    );
  }

  return (
    <div className="page-container">
      <h2 style={{ margin: 0, fontSize: 'var(--text-lg)' }}>{t('analytics.title')}</h2>

      {!data ? (
        <div>{t('common.loading')}</div>
      ) : (
        <>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(3, minmax(180px, 1fr))',
              gap: 12,
            }}
          >
            <div className="card">
              <div className="field-label">{t('analytics.totalRuns')}</div>
              <div style={{ fontSize: '1.4rem', fontWeight: 600, marginTop: 4 }}>
                {formatNumber(data.totalRunsSampled)}
              </div>
            </div>
            <div className="card">
              <div className="field-label">{t('analytics.totalTokens')}</div>
              <div style={{ fontSize: '1.4rem', fontWeight: 600, marginTop: 4 }}>
                {formatNumber(data.totalTokens)}
              </div>
            </div>
            <div className="card">
              <div className="field-label">{t('analytics.totalCost')}</div>
              <div style={{ fontSize: '1.4rem', fontWeight: 600, marginTop: 4 }}>
                {formatCurrency(data.totalCostUsd)}
              </div>
            </div>
          </div>

          {data.byWorkflow.length === 0 && data.byModel.length === 0 ? (
            <div className="card" style={{ color: 'var(--text-muted)' }}>
              {t('analytics.empty')}
            </div>
          ) : (
            <>
              <div className="card">
                <h3 style={{ marginTop: 0, fontSize: 'var(--text-base)' }}>
                  {t('analytics.byWorkflow')}
                </h3>
                <table className="table">
                  <thead>
                    <tr>
                      <th>{t('runs.colWorkflow')}</th>
                      <th>{t('analytics.totalRuns')}</th>
                      <th>{t('runs.colTokens')}</th>
                      <th>{t('runs.colCost')}</th>
                      <th>{t('runs.colDuration')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.byWorkflow.map((w) => (
                      <tr key={w.workflowId}>
                        <td>{w.workflowName}</td>
                        <td>{formatNumber(w.runs)}</td>
                        <td>{formatNumber(w.tokens)}</td>
                        <td>{formatCurrency(w.costUsd)}</td>
                        <td>{t('common.ms', { value: w.avgDurationMs })}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="card">
                <h3 style={{ marginTop: 0, fontSize: 'var(--text-base)' }}>
                  {t('analytics.byModel')}
                </h3>
                <table className="table">
                  <thead>
                    <tr>
                      <th>{t('policy.provider')}</th>
                      <th>{t('policy.model')}</th>
                      <th>{t('runs.colTokens')}</th>
                      <th>{t('runs.colCost')}</th>
                      <th>{t('runs.colDuration')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.byModel.map((m) => (
                      <tr key={`${m.provider}/${m.model}`}>
                        <td className="mono">{m.provider}</td>
                        <td className="mono">{m.model}</td>
                        <td>{formatNumber(m.tokens)}</td>
                        <td>{formatCurrency(m.costUsd)}</td>
                        <td>{t('common.ms', { value: m.avgLatencyMs })}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
