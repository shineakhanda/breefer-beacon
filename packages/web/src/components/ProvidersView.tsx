import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api } from '../api/client';
import type {
  CredentialRecord,
  CredentialTypeItem,
  ModelPolicyConfig,
  ProviderCatalogItem,
  ProviderModelItem,
} from '../api/types';
import { useI18n } from '../i18n/I18nContext';
import { Icon } from './ui/Icon';
import { EmptyState, LoadingState, PageHeader } from './ui/Primitives';

interface ProvidersViewProps {
  onNavigate: (view: 'providers' | 'policy' | 'credentials' | 'admin') => void;
  onConfigureProvider: (credentialType: string) => void;
  onChanged?: () => void;
}

interface LocalPreset {
  id: string;
  name: string;
  baseUrl: string;
}

const LOCAL_PRESETS: LocalPreset[] = [
  { id: 'ollama', name: 'Ollama', baseUrl: 'http://localhost:11434/v1' },
  { id: 'lmstudio', name: 'LM Studio', baseUrl: 'http://localhost:1234/v1' },
  { id: 'vllm', name: 'vLLM', baseUrl: 'http://localhost:8000/v1' },
];

function modelMetadata(model: ProviderModelItem): string {
  const parts: string[] = [];
  if (model.contextWindow) {
    parts.push(`${Math.round(model.contextWindow / 1000)}k ctx`);
  }
  if (typeof model.inputCostPer1MTokensUsd === 'number') {
    const input = model.inputCostPer1MTokensUsd;
    const output = model.outputCostPer1MTokensUsd ?? 0;
    parts.push(input === 0 && output === 0 ? 'local / free' : `$${input}/$${output} per 1M`);
  }
  return parts.join(' · ');
}

export function ProvidersView({ onNavigate, onConfigureProvider, onChanged }: ProvidersViewProps) {
  const { t } = useI18n();
  const [providers, setProviders] = useState<ProviderCatalogItem[]>([]);
  const [credentials, setCredentials] = useState<CredentialRecord[]>([]);
  const [policy, setPolicy] = useState<ModelPolicyConfig | null>(null);
  const [credentialTypes, setCredentialTypes] = useState<CredentialTypeItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const [baseUrl, setBaseUrl] = useState(LOCAL_PRESETS[0]?.baseUrl ?? '');
  const [localName, setLocalName] = useState('');
  const [localKey, setLocalKey] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [providersRes, credsRes, policyRes, typesRes] = await Promise.all([
        api.getProviders(),
        api.listCredentials(100, 0),
        api.getModelPolicy(),
        api.getCredentialTypes(),
      ]);
      setProviders(providersRes.items);
      setCredentials(credsRes.items);
      setPolicy(policyRes);
      setCredentialTypes(typesRes.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('providers.loadError'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleTestCredential = async (credentialId: string) => {
    setBusyKey(`test:${credentialId}`);
    setError(null);
    setStatus(null);
    try {
      const res = await api.testCredential(credentialId);
      if (res.ok) setStatus(res.message);
      else setError(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('providers.testFailed'));
    } finally {
      setBusyKey(null);
    }
  };

  const toggleModelPolicy = async (provider: ProviderCatalogItem, model: ProviderModelItem) => {
    if (!policy) return;
    const key = `model:${provider.id}:${model.id}`;
    setBusyKey(key);
    setError(null);
    setStatus(null);
    try {
      const matchesExact = (rule: ModelPolicyConfig['rules'][number]) =>
        rule.provider === provider.id && rule.model === model.id && !rule.workflowId;
      let rules;
      if (model.policy.allowed) {
        const existingBlock = policy.rules.some(
          (rule) => matchesExact(rule) && rule.effect === 'deny',
        );
        if (existingBlock) {
          rules = policy.rules.filter((rule) => !(matchesExact(rule) && rule.effect === 'deny'));
        } else {
          const nextId = `ui-deny-${provider.id}-${model.id}`.replace(/[^a-zA-Z0-9._-]/g, '-');
          rules = [
            ...policy.rules.filter((rule) => !(matchesExact(rule) && rule.effect === 'allow')),
            {
              id: nextId,
              effect: 'deny' as const,
              provider: provider.id,
              model: model.id,
              reason: t('providers.blockedByAdmin'),
            },
          ];
        }
      } else {
        rules = [
          ...policy.rules.filter((rule) => !(matchesExact(rule) && rule.effect === 'deny')),
          {
            id: `ui-allow-${provider.id}-${model.id}`.replace(/[^a-zA-Z0-9._-]/g, '-'),
            effect: 'allow' as const,
            provider: provider.id,
            model: model.id,
            reason: t('providers.allowedByAdmin'),
          },
        ];
      }
      const nextPolicy: ModelPolicyConfig = { ...policy, rules };
      const [saved, freshProviders] = await Promise.all([
        api.saveModelPolicy(nextPolicy),
        api.getProviders(),
      ]);
      setPolicy(saved);
      if (freshProviders && Array.isArray(freshProviders.items)) {
        setProviders(freshProviders.items);
        const updated = freshProviders.items
          .find((item) => item.id === provider.id)
          ?.models.find((item) => item.id === model.id);
        if (updated) {
          setStatus(
            updated.policy.allowed
              ? t('providers.modelAllowed', { model: model.id })
              : t('providers.modelBlocked', { model: model.id }),
          );
        }
      }
      onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('providers.policySaveFailed'));
    } finally {
      setBusyKey(null);
    }
  };

  const handleAddLocalProvider = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setStatus(null);
    const trimmedUrl = baseUrl.trim();
    if (!trimmedUrl) {
      setError(t('providers.baseUrlRequired'));
      return;
    }
    setBusyKey('local:add');
    try {
      const data: Record<string, string> = { baseUrl: trimmedUrl };
      if (localKey.trim()) data['apiKey'] = localKey.trim();
      const created = await api.createCredential({
        name: localName.trim() || t('providers.localDefaultName'),
        type: 'openai_compatible_api',
        data,
      });
      setStatus(t('providers.localCreated', { name: created.name }));
      setLocalName('');
      setLocalKey('');
      const test = await api.testCredential(created.id);
      setStatus(
        test.ok
          ? `${t('providers.localCreated', { name: created.name })} ${test.message}`
          : test.message,
      );
      if (!test.ok) setError(test.message);
      await load();
      onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('providers.localCreateFailed'));
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div className="page-container">
      <PageHeader
        eyebrow={t('providers.eyebrow')}
        title={t('providers.title')}
        description={t('providers.description')}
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
            <button type="button" className="btn btn-sm" onClick={() => onNavigate('credentials')}>
              <Icon name="credentials" size={13} />
              {t('nav.credentials')}
            </button>
            <button type="button" className="btn btn-sm" onClick={() => onNavigate('policy')}>
              <Icon name="policy" size={13} />
              {t('nav.policy')}
            </button>
          </>
        }
      />

      {error && <div className="error-inline">{error}</div>}
      {status && <div className="success-inline">{status}</div>}

      <section className="local-provider-callout">
        <div className="card-header" style={{ marginBottom: 0 }}>
          <div>
            <h2 className="card-title">{t('providers.localTitle')}</h2>
            <p className="card-subtitle">{t('providers.localDescription')}</p>
          </div>
          <span className="chip">OpenAI-compatible</span>
        </div>
        <div className="preset-list">
          {LOCAL_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              className="preset-btn"
              onClick={() => {
                setBaseUrl(preset.baseUrl);
                if (!localName.trim()) setLocalName(`${preset.name} (local)`);
              }}
            >
              <span>{preset.name}</span>
              <small>{preset.baseUrl}</small>
            </button>
          ))}
          <button
            type="button"
            className="preset-btn"
            onClick={() => {
              setBaseUrl('http://localhost:11434/v1');
              setLocalName('Ollama (local)');
            }}
          >
            <span>{t('providers.ollamaQuick')}</span>
            <small>llama3.2 · qwen2.5-coder</small>
          </button>
        </div>
        <form onSubmit={(e) => void handleAddLocalProvider(e)} className="filter-row">
          <input
            className="input"
            style={{ flex: '1 1 220px' }}
            aria-label={t('providers.baseUrl')}
            placeholder={t('providers.baseUrlPlaceholder')}
            value={baseUrl}
            onChange={(e) => setBaseUrl(e.target.value)}
            required
          />
          <input
            className="input"
            style={{ flex: '1 1 160px' }}
            aria-label={t('providers.localName')}
            placeholder={t('providers.localNamePlaceholder')}
            value={localName}
            onChange={(e) => setLocalName(e.target.value)}
          />
          <input
            className="input"
            style={{ flex: '1 1 140px' }}
            aria-label={t('providers.localApiKey')}
            placeholder={t('providers.localApiKeyPlaceholder')}
            type="password"
            value={localKey}
            onChange={(e) => setLocalKey(e.target.value)}
          />
          <button
            type="submit"
            className="btn btn-sm btn-primary"
            disabled={busyKey === 'local:add'}
          >
            <Icon name="plus" size={13} />
            {busyKey === 'local:add' ? t('common.saving') : t('providers.localAdd')}
          </button>
        </form>
        <span className="field-help">{t('providers.localHelp')}</span>
      </section>

      {loading && providers.length === 0 ? (
        <div className="card">
          <LoadingState label={t('common.loading')} />
        </div>
      ) : providers.length === 0 ? (
        <EmptyState
          icon="providers"
          title={t('providers.empty')}
          description={t('providers.emptyHint')}
        />
      ) : (
        <div className="provider-grid">
          {providers.map((provider) => {
            const matching = credentials.filter((c) => c.type === provider.credentialType);
            const allowed = provider.models.filter((model) => model.policy.allowed).length;
            const typeDef = credentialTypes.find((ct) => ct.type === provider.credentialType);
            return (
              <article key={provider.id} className="provider-card">
                <div className="provider-head">
                  <div>
                    <h3>{provider.name}</h3>
                    <span className="provider-id">{provider.id}</span>
                  </div>
                  <span className="chip">
                    {allowed}/{provider.models.length} {t('overview.allowed')}
                  </span>
                </div>
                <div className="provider-actions">
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => onConfigureProvider(provider.credentialType)}
                  >
                    <Icon name="plus" size={12} />
                    {t('providers.addCredential')}
                  </button>
                  {matching.length > 0 && (
                    <select
                      className="select"
                      style={{ width: 'auto', maxWidth: 150 }}
                      aria-label={t('providers.testConnection')}
                      defaultValue=""
                      onChange={(e) => {
                        if (e.target.value) void handleTestCredential(e.target.value);
                      }}
                    >
                      <option value="">{t('providers.testConnection')}</option>
                      {matching.map((cred) => (
                        <option key={cred.id} value={cred.id}>
                          {cred.name}
                        </option>
                      ))}
                    </select>
                  )}
                  <span className="meta-text">
                    {t('providers.credentialsCount', { count: matching.length })}
                  </span>
                </div>
                {typeDef && (
                  <span className="field-help">
                    {t('providers.credentialType')}: <span className="mono">{typeDef.type}</span>
                  </span>
                )}
                <div className="model-list">
                  {provider.models.map((model) => (
                    <div key={model.id} className="model-row">
                      <div className="model-main">
                        <span className="model-name">{model.displayName}</span>
                        <span className="model-meta">
                          {model.id}
                          {modelMetadata(model) ? ` · ${modelMetadata(model)}` : ''}
                        </span>
                        {!model.policy.allowed && (
                          <span className="model-meta">— {model.policy.reason}</span>
                        )}
                      </div>
                      <div className="model-actions">
                        <span
                          className={`badge ${model.policy.allowed ? 'badge-allow' : 'badge-deny'}`}
                          title={`${model.policy.ruleId}: ${model.policy.reason}`}
                        >
                          {model.policy.allowed ? t('policy.allow') : t('policy.deny')}
                        </span>
                        <button
                          type="button"
                          className="btn btn-sm"
                          disabled={busyKey === `model:${provider.id}:${model.id}` || !policy}
                          onClick={() => void toggleModelPolicy(provider, model)}
                        >
                          {model.policy.allowed ? t('providers.block') : t('providers.allow')}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
