import { useCallback, useEffect, useState } from 'react';
import { api } from '../api/client';
import type {
  AdminSystemInfo,
  AnalyticsCostsResponse,
  ExecutionRun,
  ModelPolicyConfig,
  ProviderCatalogItem,
  WorkflowTemplateItem,
} from '../api/types';
import { useI18n } from '../i18n/I18nContext';
import type { ViewId } from '../navigation';
import { formatBytes, formatDuration, formatUptime } from '../utils/format';
import { Icon } from './ui/Icon';
import { EmptyState, LoadingState, PageHeader, StatCard } from './ui/Primitives';

interface OverviewViewProps {
  apiOnline: boolean | null;
  onNavigate: (view: ViewId) => void;
  onNewWorkflow: () => void;
}

function isSystemInfo(value: unknown): value is AdminSystemInfo {
  return (
    typeof value === 'object' &&
    value !== null &&
    'counts' in value &&
    typeof (value as AdminSystemInfo).counts === 'object'
  );
}

function isAnalytics(value: unknown): value is AnalyticsCostsResponse {
  return (
    typeof value === 'object' &&
    value !== null &&
    Array.isArray((value as AnalyticsCostsResponse).byWorkflow) &&
    Array.isArray((value as AnalyticsCostsResponse).byModel)
  );
}

export function OverviewView({ apiOnline, onNavigate, onNewWorkflow }: OverviewViewProps) {
  const { t, formatDate, formatNumber, formatCurrency } = useI18n();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [system, setSystem] = useState<AdminSystemInfo | null>(null);
  const [runs, setRuns] = useState<ExecutionRun[]>([]);
  const [runTotal, setRunTotal] = useState(0);
  const [analytics, setAnalytics] = useState<AnalyticsCostsResponse | null>(null);
  const [providers, setProviders] = useState<ProviderCatalogItem[]>([]);
  const [policy, setPolicy] = useState<ModelPolicyConfig | null>(null);
  const [templates, setTemplates] = useState<WorkflowTemplateItem[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [systemRes, runsRes, analyticsRes, providersRes, policyRes, templatesRes] =
        await Promise.all([
          api.getAdminSystem().catch(() => null),
          api.listRuns({ limit: 6, offset: 0 }).catch(() => null),
          api.getAnalyticsCosts().catch(() => null),
          api.getProviders().catch(() => null),
          api.getModelPolicy().catch(() => null),
          api.listTemplates().catch(() => null),
        ]);

      if (!systemRes && !runsRes && !analyticsRes) {
        setError(t('overview.loadError'));
      }
      setSystem(isSystemInfo(systemRes) ? systemRes : null);
      if (runsRes && Array.isArray(runsRes.items)) {
        setRuns(runsRes.items);
        setRunTotal(typeof runsRes.total === 'number' ? runsRes.total : runsRes.items.length);
      } else {
        setRuns([]);
        setRunTotal(0);
      }
      setAnalytics(isAnalytics(analyticsRes) ? analyticsRes : null);
      setProviders(providersRes && Array.isArray(providersRes.items) ? providersRes.items : []);
      setTemplates(templatesRes && Array.isArray(templatesRes.items) ? templatesRes.items : []);
      setPolicy(policyRes && Array.isArray(policyRes.rules) ? policyRes : null);
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  const totalModels = providers.reduce((sum, provider) => sum + provider.models.length, 0);
  const allowedModels = providers.reduce(
    (sum, provider) => sum + provider.models.filter((model) => model.policy.allowed).length,
    0,
  );

  const byWorkflow = [...(analytics?.byWorkflow ?? [])].sort((a, b) => b.costUsd - a.costUsd);
  const costDriven = (analytics?.totalCostUsd ?? 0) > 0;
  const maxWorkflowMetric = Math.max(
    1,
    ...byWorkflow.map((row) => (costDriven ? row.costUsd : row.tokens)),
  );
  const byModel = [...(analytics?.byModel ?? [])].sort((a, b) => b.tokens - a.tokens).slice(0, 5);
  const maxModelTokens = Math.max(1, ...byModel.map((row) => row.tokens));
  const online = apiOnline !== false;

  return (
    <div className="page-container">
      <PageHeader
        eyebrow={t('overview.eyebrow')}
        title={t('overview.title')}
        description={t('overview.description')}
        actions={
          <>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => void load()}
              disabled={loading}
            >
              <Icon name="refresh" size={13} />
              {t('common.refresh')}
            </button>
            <button type="button" className="btn btn-sm" onClick={() => onNavigate('runs')}>
              <Icon name="history" size={13} />
              {t('runs.title')}
            </button>
            <button type="button" className="btn btn-sm btn-primary" onClick={onNewWorkflow}>
              <Icon name="plus" size={13} />
              {t('workflow.new')}
            </button>
          </>
        }
      />

      {error && <div className="error-inline">{error}</div>}

      {loading && !system ? (
        <div className="card">
          <LoadingState label={t('common.loading')} />
        </div>
      ) : (
        <>
          <div className="stat-grid">
            <StatCard
              label={t('overview.workflows')}
              value={system?.counts.workflows ?? 0}
              hint={t('overview.workflowsHint')}
              icon="workflow"
            />
            <StatCard
              label={t('overview.executions')}
              value={formatNumber(runTotal)}
              hint={t('overview.executionsHint')}
              icon="history"
            />
            <StatCard
              label={t('overview.tokens')}
              value={formatNumber(analytics?.totalTokens ?? 0)}
              hint={t('analytics.sampleHint', {
                count: analytics?.totalRunsSampled ?? 0,
              })}
              icon="activity"
            />
            <StatCard
              label={t('overview.cost')}
              value={formatCurrency(analytics?.totalCostUsd ?? 0)}
              hint={t('overview.costHint')}
              icon="zap"
            />
            <StatCard
              label={t('overview.credentials')}
              value={system?.counts.credentials ?? 0}
              hint={t('overview.credentialsHint')}
              icon="credentials"
            />
            <StatCard
              label={t('overview.customNodes')}
              value={system?.counts.customNodes ?? 0}
              hint={t('overview.customNodesHint')}
              icon="custom"
            />
          </div>

          <div className="overview-grid">
            <div className="stack">
              <section className="card">
                <div className="card-header">
                  <div>
                    <h2 className="card-title">{t('overview.recentRuns')}</h2>
                    <p className="card-subtitle">{t('overview.recentRunsHint')}</p>
                  </div>
                  <button
                    type="button"
                    className="btn btn-sm btn-ghost"
                    onClick={() => onNavigate('runs')}
                  >
                    {t('overview.viewAll')}
                    <Icon name="chevronRight" size={12} />
                  </button>
                </div>
                {runs.length === 0 ? (
                  <EmptyState
                    icon="history"
                    title={t('overview.noRunsTitle')}
                    description={t('runs.empty')}
                    action={
                      <button type="button" className="btn btn-sm" onClick={onNewWorkflow}>
                        {t('workflow.new')}
                      </button>
                    }
                  />
                ) : (
                  <div>
                    {runs.map((run) => (
                      <div key={run.id} className="run-row-mini">
                        <div className="run-row-main">
                          <span className="run-row-name">{run.workflowName}</span>
                          <span className="run-row-meta">
                            {run.mode} · {formatDate(run.startedAt)} ·{' '}
                            {formatDuration(run.durationMs)}
                          </span>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span className={`badge badge-${run.status}`}>{run.status}</span>
                          <span className="run-row-meta">{formatCurrency(run.totalCostUsd)}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="card">
                <div className="card-header">
                  <div>
                    <h2 className="card-title">{t('overview.spendByWorkflow')}</h2>
                    <p className="card-subtitle">
                      {t('analytics.sampleHint', {
                        count: analytics?.totalRunsSampled ?? 0,
                      })}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="btn btn-sm btn-ghost"
                    onClick={() => onNavigate('analytics')}
                  >
                    {t('overview.viewAll')}
                    <Icon name="chevronRight" size={12} />
                  </button>
                </div>
                {byWorkflow.length === 0 ? (
                  <EmptyState
                    title={t('overview.noAnalyticsTitle')}
                    description={t('analytics.empty')}
                  />
                ) : (
                  <div className="stack" style={{ gap: 10 }}>
                    {byWorkflow.slice(0, 5).map((row) => {
                      const metric = costDriven ? row.costUsd : row.tokens;
                      return (
                        <div key={row.workflowId} className="bar-row">
                          <div className="bar-row-head">
                            <span className="bar-row-label">{row.workflowName}</span>
                            <span className="bar-row-value">
                              {formatCurrency(row.costUsd)} · {formatNumber(row.tokens)} tok
                            </span>
                          </div>
                          <div className="bar-track">
                            <div
                              className="bar-fill"
                              style={{
                                width: `${Math.max(3, Math.round((metric / maxWorkflowMetric) * 100))}%`,
                              }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              <section className="card">
                <div className="card-header">
                  <div>
                    <h2 className="card-title">{t('overview.modelMix')}</h2>
                    <p className="card-subtitle">{t('overview.modelMixHint')}</p>
                  </div>
                </div>
                {byModel.length === 0 ? (
                  <EmptyState
                    title={t('overview.noAnalyticsTitle')}
                    description={t('analytics.empty')}
                  />
                ) : (
                  <div className="stack" style={{ gap: 10 }}>
                    {byModel.map((row) => (
                      <div key={`${row.provider}/${row.model}`} className="bar-row">
                        <div className="bar-row-head">
                          <span className="bar-row-label mono">
                            {row.provider}/{row.model}
                          </span>
                          <span className="bar-row-value">
                            {formatNumber(row.tokens)} tok · {formatCurrency(row.costUsd)}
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
                )}
              </section>
            </div>

            <div className="stack">
              <section className="card">
                <div className="card-header">
                  <h2 className="card-title">{t('overview.systemHealth')}</h2>
                  <span className="badge badge-completed">{t('overview.operational')}</span>
                </div>
                <div className="health-list">
                  <div className="health-row">
                    <span className="health-row-label">
                      <span className={`status-dot${online ? '' : ' offline'}`} />
                      {t('overview.api')}
                    </span>
                    <span className="health-row-value">
                      {online ? t('status.online') : t('status.offline')}
                    </span>
                  </div>
                  <div className="health-row">
                    <span className="health-row-label">{t('overview.version')}</span>
                    <span className="health-row-value">{system?.version ?? '—'}</span>
                  </div>
                  <div className="health-row">
                    <span className="health-row-label">{t('overview.uptime')}</span>
                    <span className="health-row-value">
                      {system ? formatUptime(system.uptimeSeconds) : '—'}
                    </span>
                  </div>
                  <div className="health-row">
                    <span className="health-row-label">{t('overview.memory')}</span>
                    <span className="health-row-value">
                      {system
                        ? `${formatBytes(system.memory.rssBytes)} RSS · ${formatBytes(system.memory.heapUsedBytes)} heap`
                        : '—'}
                    </span>
                  </div>
                  <div className="health-row">
                    <span className="health-row-label">{t('overview.database')}</span>
                    <span className="health-row-value">
                      {system
                        ? `${formatBytes(system.storage.dbSizeBytes)} · ${system.storage.driver}`
                        : '—'}
                    </span>
                  </div>
                  <div className="health-row">
                    <span className="health-row-label">{t('overview.scheduler')}</span>
                    <span className="health-row-value">
                      {system?.scheduler.enabled ? t('common.enabled') : t('common.disabled')}
                    </span>
                  </div>
                </div>
                <div className="quick-actions" style={{ marginTop: 12 }}>
                  <button type="button" className="btn btn-sm" onClick={() => onNavigate('admin')}>
                    <Icon name="admin" size={13} />
                    {t('nav.admin')}
                  </button>
                </div>
              </section>

              <section className="card">
                <div className="card-header">
                  <h2 className="card-title">{t('overview.workspace')}</h2>
                </div>
                <div className="health-list">
                  <div className="health-row">
                    <span className="health-row-label">{t('overview.providers')}</span>
                    <span className="health-row-value">
                      {providers.length} · {allowedModels}/{totalModels}{' '}
                      {t('overview.modelsAllowed')}
                    </span>
                  </div>
                  <div className="health-row">
                    <span className="health-row-label">{t('overview.policyRules')}</span>
                    <span className="health-row-value">
                      {policy ? policy.rules.length : '—'} ({policy?.defaultAction ?? '—'})
                    </span>
                  </div>
                  <div className="health-row">
                    <span className="health-row-label">{t('overview.templates')}</span>
                    <span className="health-row-value">{templates.length}</span>
                  </div>
                </div>
                <div className="quick-actions" style={{ marginTop: 12 }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => onNavigate('providers')}
                  >
                    <Icon name="providers" size={13} />
                    {t('nav.providers')}
                  </button>
                  <button type="button" className="btn btn-sm" onClick={() => onNavigate('policy')}>
                    <Icon name="policy" size={13} />
                    {t('nav.policy')}
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => onNavigate('templates')}
                  >
                    <Icon name="templates" size={13} />
                    {t('nav.templates')}
                  </button>
                </div>
              </section>

              <section className="card">
                <div className="card-header">
                  <h2 className="card-title">{t('overview.providerStatus')}</h2>
                </div>
                {providers.length === 0 ? (
                  <EmptyState
                    title={t('overview.noProvidersTitle')}
                    description={t('overview.noProvidersHint')}
                    action={
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => onNavigate('providers')}
                      >
                        {t('nav.providers')}
                      </button>
                    }
                  />
                ) : (
                  <div className="health-list">
                    {providers.map((provider) => {
                      const allowed = provider.models.filter(
                        (model) => model.policy.allowed,
                      ).length;
                      return (
                        <div key={provider.id} className="health-row">
                          <span className="health-row-label">{provider.name}</span>
                          <span className="health-row-value">
                            {allowed}/{provider.models.length} {t('overview.allowed')}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
