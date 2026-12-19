import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api } from '../api/client';
import type {
  CustomNodeRecord,
  CustomNodeSpecInput,
  NodePort,
  ParameterDefinition,
} from '../api/types';
import { useI18n } from '../i18n/I18nContext';

interface CustomNodesViewProps {
  onChanged: () => void;
}

interface FormState {
  id: string;
  name: string;
  description: string;
  category: string;
  icon: string;
  inputsJson: string;
  outputsJson: string;
  parametersJson: string;
  credentialTypes: string;
  code: string;
  timeoutMs: string;
}

const EMPTY_FORM: FormState = {
  id: 'custom.myNode',
  name: 'My Node',
  description: 'Transforms input with custom JavaScript.',
  category: 'Custom',
  icon: 'puzzle',
  inputsJson: '[{"name":"main","type":"json"}]',
  outputsJson: '[{"name":"main","type":"json"}]',
  parametersJson: '[]',
  credentialTypes: '',
  code: 'return { ...input, processed: true };',
  timeoutMs: '2000',
};

const CATEGORIES = [
  'Custom',
  'Triggers',
  'HTTP/API',
  'Data Transform',
  'Logic/Flow',
  'Files',
  'Database',
  'Messaging',
  'LLM',
  'Utility',
];

function parseJsonField<T>(raw: string, label: string): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    throw new Error(`${label}: invalid JSON`);
  }
}

function buildPayload(form: FormState): CustomNodeSpecInput {
  return {
    id: form.id.trim(),
    name: form.name.trim(),
    description: form.description,
    category: form.category,
    icon: form.icon.trim() || 'puzzle',
    inputs: parseJsonField<NodePort[]>(form.inputsJson, 'Inputs'),
    outputs: parseJsonField<NodePort[]>(form.outputsJson, 'Outputs'),
    parameters: parseJsonField<ParameterDefinition[]>(form.parametersJson, 'Parameters'),
    credentialTypes: form.credentialTypes
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    code: form.code,
    timeoutMs: Math.max(50, Math.min(30_000, Number(form.timeoutMs) || 2000)),
  };
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : 'Unexpected error';
}

export function CustomNodesView({ onChanged }: CustomNodesViewProps) {
  const { t, formatDate } = useI18n();
  const [items, setItems] = useState<CustomNodeRecord[]>([]);
  const [form, setForm] = useState<FormState>({ ...EMPTY_FORM });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [testInput, setTestInput] = useState('{\n  "name": "Ada"\n}');
  const [testResult, setTestResult] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async () => {
    const res = await api.listCustomNodes();
    setItems(res.items);
  }, []);

  useEffect(() => {
    void reload().catch((err) => setError(errorMessage(err)));
  }, [reload]);

  const updateField = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const resetForm = () => {
    setForm({ ...EMPTY_FORM });
    setEditingId(null);
    setTestResult(null);
  };

  const handleEdit = (item: CustomNodeRecord) => {
    setEditingId(item.id);
    setTestResult(null);
    setNotice(null);
    setError(null);
    setForm({
      id: item.id,
      name: item.name,
      description: item.description,
      category: item.category,
      icon: item.icon,
      inputsJson: JSON.stringify(item.inputs, null, 2),
      outputsJson: JSON.stringify(item.outputs, null, 2),
      parametersJson: JSON.stringify(item.parameters, null, 2),
      credentialTypes: item.credentialTypes.join(', '),
      code: item.code,
      timeoutMs: String(item.timeoutMs),
    });
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const payload = buildPayload(form);
      if (editingId) {
        await api.updateCustomNode(editingId, { ...payload, id: editingId });
      } else {
        await api.createCustomNode(payload);
      }
      setEditingId(payload.id);
      setNotice(t('custom.saved'));
      await reload();
      onChanged();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (id: string) => {
    setError(null);
    setNotice(null);
    try {
      await api.deleteCustomNode(id);
      if (editingId === id) resetForm();
      await reload();
      onChanged();
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const handleTest = async () => {
    setError(null);
    setNotice(null);
    setTestResult(null);
    try {
      const payload = buildPayload(form);
      const input = parseJsonField<Record<string, unknown>>(testInput, 'Test input');
      const res = await api.testCustomNode({ spec: payload, input });
      if (res.ok) {
        setTestResult(JSON.stringify(res.output ?? {}, null, 2));
      } else {
        setError(
          res.error ? `${res.error.message} — ${res.error.fixHint}` : t('custom.testFailed'),
        );
      }
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <div className="page-container">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 'var(--text-lg)' }}>{t('custom.title')}</h2>
          <div style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)', marginTop: 4 }}>
            {t('custom.subtitle')}
          </div>
        </div>
        <button type="button" className="btn" onClick={resetForm}>
          {t('custom.new')}
        </button>
      </div>

      {error && <div className="error-inline">{error}</div>}
      {notice && (
        <div className="badge badge-completed" style={{ padding: '8px 10px' }}>
          {notice}
        </div>
      )}

      <form
        className="card"
        onSubmit={(e) => void handleSave(e)}
        style={{ display: 'grid', gap: 12 }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <h3 style={{ margin: 0, fontSize: 'var(--text-base)' }}>
            {editingId ? t('custom.edit') : t('custom.new')}
          </h3>
          {editingId && <span className="mono">{editingId}</span>}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
          <div className="field-group">
            <label className="field-label" htmlFor="custom-id">
              {t('custom.id')}
            </label>
            <input
              id="custom-id"
              className="input mono"
              required
              disabled={Boolean(editingId)}
              value={form.id}
              onChange={(e) => updateField('id', e.target.value)}
              placeholder="custom.myNode"
            />
            <span className="field-help">{t('custom.idHint')}</span>
          </div>
          <div className="field-group">
            <label className="field-label" htmlFor="custom-name">
              {t('custom.name')}
            </label>
            <input
              id="custom-name"
              className="input"
              required
              value={form.name}
              onChange={(e) => updateField('name', e.target.value)}
            />
          </div>
          <div className="field-group">
            <label className="field-label" htmlFor="custom-category">
              {t('custom.category')}
            </label>
            <select
              id="custom-category"
              className="select"
              value={form.category}
              onChange={(e) => updateField('category', e.target.value)}
            >
              {CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
          <div className="field-group">
            <label className="field-label" htmlFor="custom-icon">
              {t('custom.icon')}
            </label>
            <input
              id="custom-icon"
              className="input"
              value={form.icon}
              onChange={(e) => updateField('icon', e.target.value)}
            />
          </div>
        </div>

        <div className="field-group">
          <label className="field-label" htmlFor="custom-description">
            {t('custom.description')}
          </label>
          <input
            id="custom-description"
            className="input"
            value={form.description}
            onChange={(e) => updateField('description', e.target.value)}
          />
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
          <div className="field-group">
            <label className="field-label" htmlFor="custom-inputs">
              {t('custom.inputs')}
            </label>
            <textarea
              id="custom-inputs"
              className="textarea"
              rows={4}
              value={form.inputsJson}
              onChange={(e) => updateField('inputsJson', e.target.value)}
            />
          </div>
          <div className="field-group">
            <label className="field-label" htmlFor="custom-outputs">
              {t('custom.outputs')}
            </label>
            <textarea
              id="custom-outputs"
              className="textarea"
              rows={4}
              value={form.outputsJson}
              onChange={(e) => updateField('outputsJson', e.target.value)}
            />
          </div>
        </div>

        <div className="field-group">
          <label className="field-label" htmlFor="custom-parameters">
            {t('custom.parameters')}
          </label>
          <textarea
            id="custom-parameters"
            className="textarea"
            rows={5}
            value={form.parametersJson}
            onChange={(e) => updateField('parametersJson', e.target.value)}
          />
          <span className="field-help">{t('custom.parametersHint')}</span>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 10 }}>
          <div className="field-group">
            <label className="field-label" htmlFor="custom-credential-types">
              {t('custom.credentialTypes')}
            </label>
            <input
              id="custom-credential-types"
              className="input mono"
              value={form.credentialTypes}
              onChange={(e) => updateField('credentialTypes', e.target.value)}
              placeholder="http_bearer, gemini_api_key"
            />
          </div>
          <div className="field-group">
            <label className="field-label" htmlFor="custom-timeout">
              {t('custom.timeoutMs')}
            </label>
            <input
              id="custom-timeout"
              className="input"
              type="number"
              min={50}
              max={30000}
              value={form.timeoutMs}
              onChange={(e) => updateField('timeoutMs', e.target.value)}
            />
          </div>
        </div>

        <div className="field-group">
          <label className="field-label" htmlFor="custom-code">
            {t('custom.code')}
          </label>
          <textarea
            id="custom-code"
            className="textarea"
            rows={10}
            spellCheck={false}
            value={form.code}
            onChange={(e) => updateField('code', e.target.value)}
          />
          <span className="field-help">{t('custom.codeHint')}</span>
        </div>

        <div style={{ display: 'flex', gap: 8 }}>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {editingId ? t('custom.update') : t('custom.save')}
          </button>
          <button type="button" className="btn" onClick={() => void handleTest()}>
            {t('custom.test')}
          </button>
          {editingId && (
            <button type="button" className="btn" onClick={resetForm}>
              {t('custom.cancelEdit')}
            </button>
          )}
        </div>

        <div className="field-group">
          <label className="field-label" htmlFor="custom-test-input">
            {t('custom.testInput')}
          </label>
          <textarea
            id="custom-test-input"
            className="textarea"
            rows={3}
            value={testInput}
            onChange={(e) => setTestInput(e.target.value)}
          />
        </div>

        {testResult && (
          <div>
            <div className="field-label">{t('custom.testOutput')}</div>
            <pre className="pre-box">{testResult}</pre>
          </div>
        )}
      </form>

      <div className="card">
        {items.length === 0 ? (
          <div style={{ color: 'var(--text-muted)' }}>{t('custom.empty')}</div>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>{t('custom.id')}</th>
                <th>{t('custom.name')}</th>
                <th>{t('custom.category')}</th>
                <th>{t('runs.colStarted')}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id}>
                  <td className="mono">{item.id}</td>
                  <td>{item.name}</td>
                  <td>{item.category}</td>
                  <td>{formatDate(item.updatedAt)}</td>
                  <td style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                    <button type="button" className="btn btn-sm" onClick={() => handleEdit(item)}>
                      {t('custom.editAction')}
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-danger"
                      onClick={() => void handleDelete(item.id)}
                    >
                      {t('custom.delete')}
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
