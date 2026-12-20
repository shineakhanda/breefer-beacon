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
import { Icon, type IconName } from './ui/Icon';
import { EmptyState, PageHeader, Skeleton, SkeletonRows, StatCard } from './ui/Primitives';

interface OverviewViewProps {
  apiOnline: boolean | null;
  onNavigate: (view: ViewId) => void;
  onNewWorkflow: () => void;
}

interface ReadinessItem {
  key: string;
  label: string;
  detail: string;
  ready: boolean;
  target: ViewId;
  icon: IconName;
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

function OverviewSkeleton({ label }: { label: string }) {
  return (
    <div className="overview-skeleton" role="status" aria-live="polite">
      <span className="sr-only">{label}</span>
      <div className="stat-grid stat-grid-primary">
        {Array.from({ length: 4 }).map((_, index) => (
          <div key={index} className="stat-card">
            <div className="stat-card-head">
              <Skeleton width="52%" height={10} />
              <Skeleton width={28} height={28} radius="8px" />
            </div>
            <Skeleton width="48%" height={26} />
            <Skeleton width="72%" height={10} />
          </div>
        ))}
      </div>
      <div className="overview-grid">
        <div className="stack">
          <div className="card">
            <Skeleton width="32%" height={12} />
            <div style={{ height: 12 }} />
            <SkeletonRows rows={4} />
          </div>
          <div className="card">
            <Skeleton width="28%" height={12} />
            <div style={{ height: 12 }} />
            <SkeletonRows rows={3} />
          </div>
        </div>
        <div className="stack">
          <div className="card">
            <Skeleton width="40%" height={12} />
            <div style={{ height: 12 }} />
            <SkeletonRows rows={4} />
          </div>
          <div className="card">
            <Skeleton width="46%" height={12} />
            <div style={{ height: 12 }} />
            <SkeletonRows rows={3} />
          </div>
        </div>
      </div>
    </div>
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
  const credentialsCount = system?.counts.credentials ?? 0;
  const customNodesCount = system?.counts.customNodes ?? 0;
  const nodesCount = system?.counts.nodes ?? 0;

  const readiness: ReadinessItem[] = [
    {
      key: 'providers',
      label: t('overview.checkProviders'),
      detail: t('overview.checkProvidersHint', { allowed: allowedModels, total: totalModels }),
      ready: providers.length > 0 && totalModels > 0,
      target: 'providers',
      icon: 'providers',
    },
    {
      key: 'policy',
      label: t('overview.checkPolicy'),
      detail: policy
        ? t('overview.checkPolicyHint', {
            count: policy.rules.length,
            action: policy.defaultAction,
          })
        : t('overview.needsSetup'),
      ready: Boolean(policy),
      target: 'policy',
      icon: 'policy',
    },
    {
      key: 'credentials',
      label: t('overview.checkCredentials'),
      detail: t('overview.checkCredentialsHint', { count: credentialsCount }),
      ready: credentialsCount > 0,
      target: 'credentials',
      icon: 'credentials',
    },
    {
      key: 'templates',
      label: t('overview.checkTemplates'),
      detail: t('overview.checkTemplatesHint', { count: templates.length }),
      ready: templates.length > 0,
      target: 'templates',
      icon: 'templates',
    },
  ];
  const readyCount = readiness.filter((item) => item.ready).length;

  const byWorkflow = [...(analytics?.byWorkflow ?? [])].sort((a, b) => b.costUsd - a.costUsd);
  const costDriven = (analytics?.totalCostUsd ?? 0) > 0;
  const maxWorkflowMetric = Math.max(
    1,
    ...byWorkflow.map((row) => (costDriven ? row.costUsd : row.tokens)),
  );
  const byModel = [...(analytics?.byModel ?? [])].sort((a, b) => b.tokens - a.tokens).slice(0, 5);
  const maxModelTokens = Math.max(1, ...byModel.map((row) => row.tokens));
  const online = apiOnline !== false;
  const healthy = online && Boolean(system);
  const memoryPercent =
    system && system.host.totalMemoryBytes > 0
      ? Math.min(100, Math.round((system.memory.rssBytes / system.host.totalMemoryBytes) * 100))
      : 0;
  const memoryTone = memoryPercent >= 85 ? 'danger' : memoryPercent >= 70 ? 'warning' : 'info';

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
        <OverviewSkeleton label={t('common.loading')} />
      ) : (
        <>
          <div className="stat-grid stat-grid-primary">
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
          </div>

          <div className="overview-signals" aria-label={t('overview.secondaryLabel')}>
            <div className="signal-card">
              <span className="signal-icon">
                <Icon name="credentials" size={14} />
              </span>
              <div>
                <div className="signal-label">{t('overview.credentials')}</div>
                <div className="signal-value">{credentialsCount}</div>
                <div className="signal-hint">{t('overview.credentialsHint')}</div>
              </div>
            </div>
            <div className="signal-card">
              <span className="signal-icon">
                <Icon name="custom" size={14} />
              </span>
              <div>
                <div className="signal-label">{t('overview.customNodes')}</div>
                <div className="signal-value">{customNodesCount}</div>
                <div className="signal-hint">{t('overview.customNodesHint')}</div>
              </div>
            </div>
            <div className="signal-card">
              <span className="signal-icon">
                <Icon name="library" size={14} />
              </span>
              <div>
                <div className="signal-label">{t('overview.nodesLabel')}</div>
                <div className="signal-value">{nodesCount}</div>
                <div className="signal-hint">{t('overview.nodesHint')}</div>
              </div>
            </div>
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
                    description={t('overview.noRunsDescription')}
                    action={
                      <button type="button" className="btn btn-sm" onClick={onNewWorkflow}>
                        {t('workflow.new')}
                      </button>
                    }
                  />
                ) : (
                  <div className="run-mini-list">
                    {runs.map((run) => (
                      <button
                        key={run.id}
                        type="button"
                        className="run-row-mini run-row-button"
                        onClick={() => onNavigate('runs')}
                      >
                        <span className="run-row-main">
                          <span className="run-row-name">{run.workflowName}</span>
                          <span className="run-row-meta">
                            {run.mode} · {formatDate(run.startedAt)} ·{' '}
                            {formatDuration(run.durationMs)}
                          </span>
                        </span>
                        <span className="run-row-side">
                          <span className={`badge badge-${run.status}`}>{run.status}</span>
                          <span className="run-row-meta run-row-cost">
                            {formatCurrency(run.totalCostUsd)}
                          </span>
                          <Icon name="chevronRight" size={12} />
                        </span>
                      </button>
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
                  <div className="stack" style={{ gap: 12 }}>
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
                  <div className="stack" style={{ gap: 12 }}>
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
                  <div>
                    <h2 className="card-title">{t('overview.systemHealth')}</h2>
                    <p className="card-subtitle">{t('overview.systemHealthHint')}</p>
                  </div>
                  <span className={`badge badge-${healthy ? 'completed' : 'failed'}`}>
                    {healthy ? t('overview.operational') : t('overview.attention')}
                  </span>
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
                    <span className="health-row-label">{t('overview.scheduler')}</span>
                    <span className="health-row-value">
                      {system?.scheduler.enabled ? t('common.enabled') : t('common.disabled')}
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
                </div>
                {system && (
                  <div className="health-meter">
                    <div className="health-meter-head">
                      <span>{t('overview.memory')}</span>
                      <span className="mono">{memoryPercent}%</span>
                    </div>
                    <div
                      className="bar-track"
                      role="progressbar"
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={memoryPercent}
                      aria-label={t('overview.memory')}
                    >
                      <div
                        className={`bar-fill ${memoryTone}`}
                        style={{ width: `${Math.max(3, memoryPercent)}%` }}
                      />
                    </div>
                    <div className="health-meter-meta">
                      <span>
                        {t('overview.memoryDetail', {
                          used: formatBytes(system.memory.rssBytes),
                          total: formatBytes(system.host.totalMemoryBytes),
                        })}
                      </span>
                      <span className="mono">{formatBytes(system.memory.heapUsedBytes)} heap</span>
                    </div>
                  </div>
                )}
                <div className="quick-actions" style={{ marginTop: 12 }}>
                  <button type="button" className="btn btn-sm" onClick={() => onNavigate('admin')}>
                    <Icon name="admin" size={13} />
                    {t('nav.admin')}
                  </button>
                </div>
              </section>

              <section className="card readiness-card">
                <div className="card-header">
                  <div>
                    <h2 className="card-title">{t('overview.workspace')}</h2>
                    <p className="card-subtitle">{t('overview.readinessHint')}</p>
                  </div>
                  <span
                    className={`badge ${readyCount === readiness.length ? 'badge-completed' : 'badge-pending'}`}
                  >
                    {t('overview.readinessProgress', {
                      done: readyCount,
                      total: readiness.length,
                    })}
                  </span>
                </div>
                <div
                  className="bar-track readiness-track"
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={readiness.length}
                  aria-valuenow={readyCount}
                  aria-label={t('overview.workspace')}
                >
                  <div
                    className="bar-fill success"
                    style={{
                      width: `${Math.max(4, Math.round((readyCount / readiness.length) * 100))}%`,
                    }}
                  />
                </div>
                <div className="readiness-list">
                  {readiness.map((item) => (
                    <div key={item.key} className={`readiness-row${item.ready ? ' is-ready' : ''}`}>
                      <span className="readiness-icon" aria-hidden="true">
                        <Icon name={item.ready ? 'check' : item.icon} size={13} />
                      </span>
                      <span className="readiness-text">
                        <strong>{item.label}</strong>
                        <span>{item.detail}</span>
                      </span>
                      <button
                        type="button"
                        className="btn btn-sm btn-ghost readiness-btn"
                        aria-label={`${t('overview.openSection')} ${item.label}`}
                        title={`${t('overview.openSection')} ${item.label}`}
                        onClick={() => onNavigate(item.target)}
                      >
                        {t('overview.openSection')}
                        <Icon name="chevronRight" size={12} />
                      </button>
                    </div>
                  ))}
                </div>
              </section>

              <section className="card">
                <div className="card-header">
                  <div>
                    <h2 className="card-title">{t('overview.providerStatus')}</h2>
                    <p className="card-subtitle">{t('overview.providerStatusHint')}</p>
                  </div>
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
                      const total = provider.models.length;
                      return (
                        <div key={provider.id} className="provider-health-row">
                          <div className="health-row">
                            <span className="health-row-label">{provider.name}</span>
                            <span className="health-row-value">
                              {allowed}/{total} {t('overview.allowed')}
                            </span>
                          </div>
                          <div className="bar-track">
                            <div
                              className="bar-fill success"
                              style={{
                                width: `${total > 0 ? Math.max(4, Math.round((allowed / total) * 100)) : 0}%`,
                              }}
                            />
                          </div>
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
