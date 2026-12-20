import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api } from '../api/client';
import type { CredentialRecord, CredentialTypeItem } from '../api/types';
import { useI18n } from '../i18n/I18nContext';
import { Icon } from './ui/Icon';
import { EmptyState, LoadingState, PageHeader } from './ui/Primitives';

interface CredentialsViewProps {
  onChanged: () => void;
  initialType?: string | null;
}

export function CredentialsView({ onChanged, initialType }: CredentialsViewProps) {
  const { t, formatDate } = useI18n();
  const [types, setTypes] = useState<CredentialTypeItem[]>([]);
  const [items, setItems] = useState<CredentialRecord[]>([]);
  const [name, setName] = useState('');
  const [selectedType, setSelectedType] = useState(initialType ?? 'gemini_api_key');
  const [fieldValues, setFieldValues] = useState<Record<string, string>>({});
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const reload = useCallback(async () => {
    setError(null);
    try {
      const [typesRes, credsRes] = await Promise.all([
        api.getCredentialTypes(),
        api.listCredentials(100, 0),
      ]);
      setTypes(typesRes.items);
      setItems(credsRes.items);
      if (typesRes.items[0] && !typesRes.items.some((item) => item.type === selectedType)) {
        setSelectedType(typesRes.items[0].type);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('credentials.loadError'));
    } finally {
      setLoading(false);
    }
  }, [selectedType, t]);

  useEffect(() => {
    void reload();
  }, [reload]);

  useEffect(() => {
    if (initialType && types.some((type) => type.type === initialType)) {
      setSelectedType(initialType);
      setFieldValues({});
    }
  }, [initialType, types]);

  const currentTypeDef = types.find((item) => item.type === selectedType);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setStatusMsg(null);
    setSaving(true);
    try {
      const created = await api.createCredential({ name, type: selectedType, data: fieldValues });
      setStatusMsg(t('credentials.created', { name: created.name }));
      setName('');
      setFieldValues({});
      await reload();
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('credentials.saveFailed'));
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async (id: string) => {
    setBusyId(id);
    setStatusMsg(null);
    setError(null);
    try {
      const res = await api.testCredential(id);
      if (res.ok) setStatusMsg(res.message);
      else setError(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('credentials.testFailed'));
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string) => {
    setBusyId(id);
    setError(null);
    setStatusMsg(null);
    try {
      await api.deleteCredential(id);
      await reload();
      onChanged();
      setStatusMsg(t('credentials.deleted'));
    } catch (err) {
      setError(err instanceof Error ? err.message : t('credentials.deleteFailed'));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="page-container">
      <PageHeader
        eyebrow={t('credentials.eyebrow')}
        title={t('credentials.title')}
        description={t('credentials.writeOnlyNote')}
        actions={
          <button type="button" className="btn btn-sm" onClick={() => void reload()}>
            <Icon name="refresh" size={13} />
            {t('common.refresh')}
          </button>
        }
      />

      {error && <div className="error-inline">{error}</div>}
      {statusMsg && <div className="success-inline">{statusMsg}</div>}

      <div className="overview-grid" style={{ alignItems: 'start' }}>
        <form
          className="card"
          onSubmit={(e) => void handleSubmit(e)}
          style={{ display: 'flex', flexDirection: 'column', gap: 10, maxWidth: 480 }}
        >
          <div className="card-header" style={{ marginBottom: 0 }}>
            <div>
              <h2 className="card-title">{t('credentials.add')}</h2>
              <p className="card-subtitle">{t('credentials.formHint')}</p>
            </div>
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="cred-name">
              {t('credentials.nameLabel')}
            </label>
            <input
              id="cred-name"
              className="input"
              required
              placeholder={t('credentials.namePlaceholder')}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="cred-type">
              {t('credentials.typeLabel')}
            </label>
            <select
              id="cred-type"
              className="select"
              value={selectedType}
              onChange={(e) => {
                setSelectedType(e.target.value);
                setFieldValues({});
              }}
            >
              {types.map((credentialType) => (
                <option key={credentialType.type} value={credentialType.type}>
                  {credentialType.displayName}
                </option>
              ))}
            </select>
            {currentTypeDef?.description && (
              <span className="field-help">{currentTypeDef.description}</span>
            )}
          </div>

          {currentTypeDef?.fields.map((field) => (
            <div key={field.name} className="field-group">
              <label className="field-label" htmlFor={`cred-field-${field.name}`}>
                {field.label}
                {field.required ? ' *' : ''}
              </label>
              <input
                id={`cred-field-${field.name}`}
                className="input"
                type={field.type === 'secret' ? 'password' : 'text'}
                required={field.required}
                placeholder={field.placeholder}
                autoComplete="off"
                value={fieldValues[field.name] ?? ''}
                onChange={(e) =>
                  setFieldValues((prev) => ({ ...prev, [field.name]: e.target.value }))
                }
              />
              {field.helpText && <span className="field-help">{field.helpText}</span>}
            </div>
          ))}

          <div className="quick-actions">
            <button type="submit" className="btn btn-primary" disabled={saving}>
              <Icon name="save" size={13} />
              {saving ? t('workflow.saving') : t('credentials.save')}
            </button>
          </div>
          <p className="field-help">{t('credentials.writeOnlyNote')}</p>
        </form>

        <section className="card" style={{ minWidth: 0 }}>
          <div className="card-header">
            <div>
              <h2 className="card-title">{t('credentials.storedTitle')}</h2>
              <p className="card-subtitle">
                {t('credentials.storedCount', { count: items.length })}
              </p>
            </div>
          </div>

          {loading && items.length === 0 ? (
            <LoadingState label={t('common.loading')} />
          ) : items.length === 0 ? (
            <EmptyState
              icon="credentials"
              title={t('credentials.emptyTitle')}
              description={t('credentials.empty')}
            />
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>{t('credentials.nameLabel')}</th>
                    <th>{t('credentials.typeLabel')}</th>
                    <th>{t('credentials.colPreview')}</th>
                    <th>{t('runs.colStarted')}</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {items.map((item) => (
                    <tr key={item.id}>
                      <td style={{ fontWeight: 500 }}>{item.name}</td>
                      <td className="mono">{item.type}</td>
                      <td>
                        <div className="tag-row">
                          {Object.entries(item.maskedPreview).map(([key, value]) => (
                            <span key={key} className="chip mono" title={`${key}: ${value}`}>
                              {key}={value}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td>{formatDate(item.updatedAt)}</td>
                      <td>
                        <div style={{ display: 'flex', gap: 4, justifyContent: 'flex-end' }}>
                          <button
                            type="button"
                            className="btn btn-sm"
                            disabled={busyId === item.id}
                            onClick={() => void handleTest(item.id)}
                          >
                            {t('credentials.test')}
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm btn-danger"
                            disabled={busyId === item.id}
                            onClick={() => void handleDelete(item.id)}
                          >
                            {t('credentials.delete')}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
