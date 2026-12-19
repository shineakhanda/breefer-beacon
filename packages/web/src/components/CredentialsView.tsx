import { useEffect, useState, type FormEvent } from 'react';
import { api } from '../api/client';
import type { CredentialRecord, CredentialTypeItem } from '../api/types';
import { useI18n } from '../i18n/I18nContext';

interface CredentialsViewProps {
  onChanged: () => void;
}

export function CredentialsView({ onChanged }: CredentialsViewProps) {
  const { t, formatDate } = useI18n();
  const [types, setTypes] = useState<CredentialTypeItem[]>([]);
  const [items, setItems] = useState<CredentialRecord[]>([]);
  const [name, setName] = useState('');
  const [selectedType, setSelectedType] = useState('gemini_api_key');
  const [fieldValues, setFieldValues] = useState<Record<string, string>>({});
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = async () => {
    const [tRes, cRes] = await Promise.all([api.getCredentialTypes(), api.listCredentials()]);
    setTypes(tRes.items);
    setItems(cRes.items);
    if (tRes.items[0] && !tRes.items.some((x) => x.type === selectedType)) {
      setSelectedType(tRes.items[0].type);
    }
  };

  useEffect(() => {
    void reload().catch((err) =>
      setError(err instanceof Error ? err.message : 'Failed to load credentials'),
    );
  }, []);

  const currentTypeDef = types.find((x) => x.type === selectedType);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setStatusMsg(null);
    try {
      await api.createCredential({ name, type: selectedType, data: fieldValues });
      setName('');
      setFieldValues({});
      await reload();
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save credential');
    }
  };

  const handleTest = async (id: string) => {
    setStatusMsg(null);
    setError(null);
    try {
      const res = await api.testCredential(id);
      if (res.ok) {
        setStatusMsg(res.message);
      } else {
        setError(res.message);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Connection test failed');
    }
  };

  const handleDelete = async (id: string) => {
    await api.deleteCredential(id);
    await reload();
    onChanged();
  };

  return (
    <div className="page-container">
      <h2 style={{ margin: 0, fontSize: 'var(--text-lg)' }}>{t('credentials.title')}</h2>
      <div style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>
        {t('credentials.writeOnlyNote')}
      </div>

      {error && <div className="error-inline">{error}</div>}
      {statusMsg && (
        <div className="badge badge-completed" style={{ padding: '8px 10px' }}>
          {statusMsg}
        </div>
      )}

      <form
        className="card"
        onSubmit={(e) => void handleSubmit(e)}
        style={{ display: 'grid', gap: 10, maxWidth: 520 }}
      >
        <div className="field-group">
          <label className="field-label" htmlFor="cred-name">
            {t('credentials.nameLabel')}
          </label>
          <input
            id="cred-name"
            className="input"
            required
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
            {types.map((ct) => (
              <option key={ct.type} value={ct.type}>
                {ct.displayName}
              </option>
            ))}
          </select>
        </div>

        {currentTypeDef?.fields.map((field) => (
          <div key={field.name} className="field-group">
            <label className="field-label" htmlFor={`cred-field-${field.name}`}>
              {field.label}
            </label>
            <input
              id={`cred-field-${field.name}`}
              className="input"
              type={field.type === 'secret' ? 'password' : 'text'}
              required={field.required}
              placeholder={field.placeholder}
              value={fieldValues[field.name] ?? ''}
              onChange={(e) =>
                setFieldValues((prev) => ({ ...prev, [field.name]: e.target.value }))
              }
            />
            {field.helpText && <span className="field-help">{field.helpText}</span>}
          </div>
        ))}

        <div>
          <button type="submit" className="btn btn-primary">
            {t('credentials.save')}
          </button>
        </div>
      </form>

      <div className="card">
        {items.length === 0 ? (
          <div style={{ color: 'var(--text-muted)' }}>{t('credentials.empty')}</div>
        ) : (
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
                  <td>{item.name}</td>
                  <td className="mono">{item.type}</td>
                  <td className="mono">{JSON.stringify(item.maskedPreview)}</td>
                  <td>{formatDate(item.updatedAt)}</td>
                  <td style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => void handleTest(item.id)}
                    >
                      {t('credentials.test')}
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-danger"
                      onClick={() => void handleDelete(item.id)}
                    >
                      {t('credentials.delete')}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
