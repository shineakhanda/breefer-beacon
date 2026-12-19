import { useEffect, useState } from 'react';
import { api } from '../api/client';
import type { AuditLogEntry, ModelPolicyConfig, ModelPolicyRule } from '../api/types';
import { useI18n } from '../i18n/I18nContext';

interface PolicyViewProps {
  onPolicySaved: () => void;
}

export function PolicyView({ onPolicySaved }: PolicyViewProps) {
  const { t, formatDate } = useI18n();
  const [policy, setPolicy] = useState<ModelPolicyConfig | null>(null);
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [error, setError] = useState<string | null>(null);

  const reload = async () => {
    const [p, a] = await Promise.all([api.getModelPolicy(), api.listAuditLogs()]);
    setPolicy(p);
    setLogs(a.items);
  };

  useEffect(() => {
    void reload().catch((err) =>
      setError(err instanceof Error ? err.message : 'Failed to load model policy'),
    );
  }, []);

  const updateRule = (idx: number, patch: Partial<ModelPolicyRule>) => {
    if (!policy) return;
    const nextRules = policy.rules.map((r, i) => (i === idx ? { ...r, ...patch } : r));
    setPolicy({ ...policy, rules: nextRules });
  };

  const addRule = () => {
    if (!policy) return;
    setPolicy({
      ...policy,
      rules: [
        ...policy.rules,
        {
          id: `rule-${policy.rules.length + 1}`,
          effect: 'deny',
          provider: 'gemini',
          model: 'gemini-1.0-pro',
          reason: 'Disabled by workspace admin',
        },
      ],
    });
  };

  const save = async () => {
    if (!policy) return;
    setError(null);
    try {
      const saved = await api.saveModelPolicy(policy);
      setPolicy(saved);
      await reload();
      onPolicySaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save policy');
    }
  };

  return (
    <div className="page-container">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h2 style={{ margin: 0, fontSize: 'var(--text-lg)' }}>{t('policy.title')}</h2>
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" className="btn" onClick={addRule}>
            {t('policy.addRule')}
          </button>
          <button type="button" className="btn btn-primary" onClick={() => void save()}>
            {t('policy.save')}
          </button>
        </div>
      </div>

      {error && <div className="error-inline">{error}</div>}

      {policy && (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <label htmlFor="policy-default-action" className="field-label">
              {t('policy.defaultAction')}
            </label>
            <select
              id="policy-default-action"
              className="select"
              style={{ width: 140 }}
              value={policy.defaultAction}
              onChange={(e) =>
                setPolicy({ ...policy, defaultAction: e.target.value as 'allow' | 'deny' })
              }
            >
              <option value="allow">{t('policy.allow')}</option>
              <option value="deny">{t('policy.deny')}</option>
            </select>
          </div>

          <table className="table">
            <thead>
              <tr>
                <th>{t('policy.ruleId')}</th>
                <th>{t('policy.effect')}</th>
                <th>{t('policy.provider')}</th>
                <th>{t('policy.model')}</th>
                <th>{t('policy.reason')}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {policy.rules.map((rule, idx) => (
                <tr key={idx}>
                  <td>
                    <input
                      className="input mono"
                      value={rule.id}
                      onChange={(e) => updateRule(idx, { id: e.target.value })}
                    />
                  </td>
                  <td>
                    <select
                      className="select"
                      value={rule.effect}
                      onChange={(e) =>
                        updateRule(idx, { effect: e.target.value as 'allow' | 'deny' })
                      }
                    >
                      <option value="allow">{t('policy.allow')}</option>
                      <option value="deny">{t('policy.deny')}</option>
                    </select>
                  </td>
                  <td>
                    <input
                      className="input mono"
                      value={rule.provider}
                      onChange={(e) => updateRule(idx, { provider: e.target.value })}
                    />
                  </td>
                  <td>
                    <input
                      className="input mono"
                      value={rule.model}
                      onChange={(e) => updateRule(idx, { model: e.target.value })}
                    />
                  </td>
                  <td>
                    <input
                      className="input"
                      value={rule.reason}
                      onChange={(e) => updateRule(idx, { reason: e.target.value })}
                    />
                  </td>
                  <td>
                    <button
                      type="button"
                      className="btn btn-sm btn-danger"
                      onClick={() =>
                        setPolicy({
                          ...policy,
                          rules: policy.rules.filter((_, i) => i !== idx),
                        })
                      }
                    >
                      {t('credentials.delete')}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="card">
        <h3 style={{ marginTop: 0, fontSize: 'var(--text-base)' }}>{t('policy.auditTitle')}</h3>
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
    </div>
  );
}
