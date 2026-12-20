import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../api/client';
import type {
  AuditLogEntry,
  ModelPolicyConfig,
  ModelPolicyRule,
  PolicySimulationResult,
  ProviderCatalogItem,
} from '../api/types';
import { useI18n } from '../i18n/I18nContext';
import { Icon } from './ui/Icon';
import { LoadingState, PageHeader } from './ui/Primitives';

interface PolicyViewProps {
  onPolicySaved: () => void;
}

export function PolicyView({ onPolicySaved }: PolicyViewProps) {
  const { t, formatDate } = useI18n();
  const [policy, setPolicy] = useState<ModelPolicyConfig | null>(null);
  const [providers, setProviders] = useState<ProviderCatalogItem[]>([]);
  const [workflows, setWorkflows] = useState<Array<{ id: string; name: string }>>([]);
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [logsTotal, setLogsTotal] = useState(0);
  const [logsOffset, setLogsOffset] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [simProvider, setSimProvider] = useState('');
  const [simModel, setSimModel] = useState('');
  const [simWorkflow, setSimWorkflow] = useState('*');
  const [simResult, setSimResult] = useState<PolicySimulationResult | null>(null);
  const [simulating, setSimulating] = useState(false);
  const logsLimit = 10;

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [policyRes, providersRes, workflowsRes, logsRes] = await Promise.all([
        api.getModelPolicy(),
        api.getProviders().catch(() => ({ items: [] as ProviderCatalogItem[] })),
        api.listWorkflows(100, 0).catch(() => null),
        api.listAuditLogs(logsLimit, logsOffset).catch(() => null),
      ]);
      if (policyRes && Array.isArray(policyRes.rules)) {
        setPolicy(policyRes);
      }
      if (providersRes && Array.isArray(providersRes.items)) {
        setProviders(providersRes.items);
        const firstProvider = providersRes.items[0];
        if (firstProvider) {
          setSimProvider((prev) =>
            prev && providersRes.items.some((provider) => provider.id === prev)
              ? prev
              : firstProvider.id,
          );
          setSimModel((prev) => prev || firstProvider.models[0]?.id || '');
        }
      }
      if (workflowsRes && Array.isArray(workflowsRes.items)) {
        setWorkflows(workflowsRes.items.map((wf) => ({ id: wf.id, name: wf.name })));
      }
      if (logsRes && Array.isArray(logsRes.items)) {
        setLogs(logsRes.items);
        setLogsTotal(typeof logsRes.total === 'number' ? logsRes.total : logsRes.items.length);
      } else {
        setLogs([]);
        setLogsTotal(0);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('policy.loadError'));
    } finally {
      setLoading(false);
    }
  }, [logsOffset, t]);

  useEffect(() => {
    void load();
  }, [load]);

  const selectedProvider = useMemo(
    () => providers.find((provider) => provider.id === simProvider) ?? providers[0] ?? null,
    [providers, simProvider],
  );

  useEffect(() => {
    if (providers.length === 0) return;
    if (!simProvider || !providers.some((provider) => provider.id === simProvider)) {
      const first = providers[0];
      if (!first) return;
      setSimProvider(first.id);
      setSimModel(first.models[0]?.id ?? '');
    } else if (!simModel) {
      const provider = providers.find((item) => item.id === simProvider);
      setSimModel(provider?.models[0]?.id ?? '');
    }
  }, [providers, simProvider, simModel]);

  const updateRule = (idx: number, patch: Partial<ModelPolicyRule>) => {
    if (!policy) return;
    setPolicy({
      ...policy,
      rules: policy.rules.map((rule, index) => (index === idx ? { ...rule, ...patch } : rule)),
    });
    setSimResult(null);
  };

  const addRule = () => {
    if (!policy) return;
    const model = selectedProvider?.models.find((item) => item.id === simModel);
    setPolicy({
      ...policy,
      rules: [
        ...policy.rules,
        {
          id: `rule-${policy.rules.length + 1}-${Date.now().toString(36)}`,
          effect: 'deny',
          provider: simProvider || selectedProvider?.id || '*',
          model: simModel || model?.id || '*',
          ...(simWorkflow && simWorkflow !== '*' ? { workflowId: simWorkflow } : {}),
          reason: t('policy.defaultRuleReason'),
        },
      ],
    });
    setSimResult(null);
  };

  const save = async () => {
    if (!policy) return;
    setSaving(true);
    setError(null);
    setStatus(null);
    try {
      const saved = await api.saveModelPolicy(policy);
      setPolicy(saved);
      await load();
      onPolicySaved();
      setStatus(t('policy.saved'));
    } catch (err) {
      setError(err instanceof Error ? err.message : t('policy.saveFailed'));
    } finally {
      setSaving(false);
    }
  };

  const runSimulation = async () => {
    if (!simProvider || !simModel) {
      setError(t('policy.simulatorNeedTarget'));
      return;
    }
    setSimulating(true);
    setSimResult(null);
    setError(null);
    try {
      const result = await api.simulateModelPolicy({
        provider: simProvider,
        model: simModel,
        workflowId: simWorkflow || '*',
        ...(policy ? { policy } : {}),
      });
      setSimResult(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('policy.simulatorFailed'));
    } finally {
      setSimulating(false);
    }
  };

  const providerModels = selectedProvider?.models ?? [];

  return (
    <div className="page-container">
      <PageHeader
        eyebrow={t('policy.eyebrow')}
        title={t('policy.title')}
        description={t('policy.description')}
        actions={
          <>
            <button type="button" className="btn btn-sm" onClick={addRule} disabled={!policy}>
              <Icon name="plus" size={13} />
              {t('policy.addRule')}
            </button>
            <button
              type="button"
              className="btn btn-sm btn-primary"
              disabled={saving || !policy}
              onClick={() => void save()}
            >
              <Icon name="save" size={13} />
              {saving ? t('workflow.saving') : t('policy.save')}
            </button>
          </>
        }
      />

      {error && <div className="error-inline">{error}</div>}
      {status && <div className="success-inline">{status}</div>}

      {loading && !policy ? (
        <div className="card">
          <LoadingState label={t('common.loading')} />
        </div>
      ) : (
        <div className="policy-layout">
          <div className="stack">
            {policy && (
              <section className="card">
                <div className="card-header">
                  <div>
                    <h2 className="card-title">{t('policy.rulesTitle')}</h2>
                    <p className="card-subtitle">{t('policy.rulesHint')}</p>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <label htmlFor="policy-default-action" className="field-label">
                      {t('policy.defaultAction')}
                    </label>
                    <select
                      id="policy-default-action"
                      className="select"
                      style={{ width: 120 }}
                      value={policy.defaultAction}
                      onChange={(e) => {
                        setPolicy({
                          ...policy,
                          defaultAction: e.target.value as 'allow' | 'deny',
                        });
                        setSimResult(null);
                      }}
                    >
                      <option value="allow">{t('policy.allow')}</option>
                      <option value="deny">{t('policy.deny')}</option>
                    </select>
                  </div>
                </div>
                {policy.rules.length === 0 ? (
                  <div className="field-help" style={{ padding: '8px 0' }}>
                    {t('policy.noRules')}
                  </div>
                ) : (
                  <div className="rule-table-wrap">
                    <table className="table">
                      <thead>
                        <tr>
                          <th>{t('policy.ruleId')}</th>
                          <th>{t('policy.effect')}</th>
                          <th>{t('policy.provider')}</th>
                          <th>{t('policy.model')}</th>
                          <th>{t('policy.workflow')}</th>
                          <th>{t('policy.reason')}</th>
                          <th />
                        </tr>
                      </thead>
                      <tbody>
                        {policy.rules.map((rule, idx) => (
                          <tr key={`${rule.id}-${idx}`}>
                            <td>
                              <input
                                className="input mono"
                                aria-label={t('policy.ruleId')}
                                value={rule.id}
                                onChange={(e) => updateRule(idx, { id: e.target.value })}
                              />
                            </td>
                            <td>
                              <select
                                className="select"
                                aria-label={t('policy.effect')}
                                value={rule.effect}
                                onChange={(e) =>
                                  updateRule(idx, {
                                    effect: e.target.value as 'allow' | 'deny',
                                  })
                                }
                              >
                                <option value="allow">{t('policy.allow')}</option>
                                <option value="deny">{t('policy.deny')}</option>
                              </select>
                            </td>
                            <td>
                              <input
                                className="input mono"
                                aria-label={t('policy.provider')}
                                value={rule.provider}
                                onChange={(e) => updateRule(idx, { provider: e.target.value })}
                              />
                            </td>
                            <td>
                              <input
                                className="input mono"
                                aria-label={t('policy.model')}
                                value={rule.model}
                                onChange={(e) => updateRule(idx, { model: e.target.value })}
                              />
                            </td>
                            <td>
                              <input
                                className="input mono"
                                aria-label={t('policy.workflow')}
                                placeholder="*"
                                value={rule.workflowId ?? ''}
                                onChange={(e) => updateRule(idx, { workflowId: e.target.value })}
                              />
                            </td>
                            <td>
                              <input
                                className="input"
                                aria-label={t('policy.reason')}
                                value={rule.reason}
                                onChange={(e) => updateRule(idx, { reason: e.target.value })}
                              />
                            </td>
                            <td>
                              <button
                                type="button"
                                className="btn btn-sm btn-danger"
                                aria-label={t('credentials.delete')}
                                title={t('credentials.delete')}
                                onClick={() => {
                                  setPolicy({
                                    ...policy,
                                    rules: policy.rules.filter((_, i) => i !== idx),
                                  });
                                  setSimResult(null);
                                }}
                              >
                                <Icon name="trash" size={12} />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                <p className="field-help" style={{ marginTop: 10 }}>
                  {t('policy.evaluationHint')}
                </p>
              </section>
            )}

            <section className="card">
              <div className="card-header">
                <div>
                  <h2 className="card-title">{t('policy.auditTitle')}</h2>
                  <p className="card-subtitle">{t('policy.auditHint')}</p>
                </div>
              </div>
              {logs.length === 0 ? (
                <div className="field-help">{t('policy.noAudit')}</div>
              ) : (
                <>
                  <div className="table-wrap">
                    <table className="table">
                      <thead>
                        <tr>
                          <th>{t('audit.colTimestamp')}</th>
                          <th>{t('audit.colEvent')}</th>
                          <th>{t('audit.colResource')}</th>
                          <th>{t('audit.colDetails')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {logs.map((entry) => (
                          <tr key={entry.id}>
                            <td>{formatDate(entry.timestamp)}</td>
                            <td className="mono">{entry.eventType}</td>
                            <td className="mono">{entry.resourceId ?? '—'}</td>
                            <td className="mono">{JSON.stringify(entry.details)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="pagination">
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={logsOffset === 0}
                      onClick={() => setLogsOffset((offset) => Math.max(0, offset - logsLimit))}
                    >
                      {t('runs.prevPage')}
                    </button>
                    <span className="meta-text">
                      {logsOffset + 1}–{Math.min(logsOffset + logsLimit, logsTotal)} / {logsTotal}
                    </span>
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={logsOffset + logsLimit >= logsTotal}
                      onClick={() => setLogsOffset((offset) => offset + logsLimit)}
                    >
                      {t('runs.nextPage')}
                    </button>
                  </div>
                </>
              )}
            </section>
          </div>

          <aside className="card simulator-card">
            <div className="card-header" style={{ marginBottom: 0 }}>
              <div>
                <h2 className="card-title">{t('policy.simulatorTitle')}</h2>
                <p className="card-subtitle">{t('policy.simulatorHint')}</p>
              </div>
              <span className="chip">{t('policy.serverEvaluated')}</span>
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="sim-provider">
                {t('policy.provider')}
              </label>
              <select
                id="sim-provider"
                className="select"
                value={selectedProvider?.id ?? ''}
                onChange={(e) => {
                  setSimProvider(e.target.value);
                  const provider = providers.find((item) => item.id === e.target.value);
                  setSimModel(provider?.models[0]?.id ?? '');
                  setSimResult(null);
                }}
              >
                {providers.length === 0 && <option value="">{t('policy.noProviders')}</option>}
                {providers.map((provider) => (
                  <option key={provider.id} value={provider.id}>
                    {provider.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="sim-model">
                {t('policy.model')}
              </label>
              <select
                id="sim-model"
                className="select"
                value={simModel}
                onChange={(e) => {
                  setSimModel(e.target.value);
                  setSimResult(null);
                }}
              >
                {providerModels.length === 0 && <option value="">{t('policy.noModels')}</option>}
                {providerModels.map((model) => (
                  <option key={model.id} value={model.id}>
                    {model.displayName} ({model.id})
                  </option>
                ))}
              </select>
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="sim-workflow">
                {t('policy.workflow')}
              </label>
              <select
                id="sim-workflow"
                className="select"
                value={simWorkflow}
                onChange={(e) => {
                  setSimWorkflow(e.target.value);
                  setSimResult(null);
                }}
              >
                <option value="*">{t('policy.anyWorkflow')}</option>
                {workflows.map((workflow) => (
                  <option key={workflow.id} value={workflow.id}>
                    {workflow.name}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              className="btn btn-sm btn-primary"
              disabled={simulating}
              onClick={() => void runSimulation()}
            >
              <Icon name="play" size={12} />
              {simulating ? t('policy.simulating') : t('policy.simulate')}
            </button>

            {simResult && (
              <div className={`simulator-result ${simResult.allowed ? 'allow' : 'deny'}`}>
                <strong>
                  {simResult.allowed ? t('policy.resultAllowed') : t('policy.resultDenied')}
                </strong>
                <span>
                  {t('policy.ruleId')}: <span className="mono">{simResult.ruleId}</span>
                </span>
                <span>{simResult.reason}</span>
                <span>
                  <span className="mono">
                    {simResult.evaluated.provider}/{simResult.evaluated.model}
                  </span>{' '}
                  · workflow <span className="mono">{simResult.evaluated.workflowId}</span>
                </span>
                <span>
                  {t('policy.defaultAction')}: {simResult.evaluated.defaultAction} ·{' '}
                  {t('policy.ruleCount', { count: simResult.evaluated.ruleCount })}
                </span>
                {simResult.usedDraft && <span className="chip">{t('policy.usedDraft')}</span>}
              </div>
            )}
            <span className="field-help">{t('policy.simulatorDraftHint')}</span>
          </aside>
        </div>
      )}
    </div>
  );
}
