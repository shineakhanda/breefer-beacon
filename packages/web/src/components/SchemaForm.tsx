import type { ParameterDefinition, ProviderCatalogItem } from '../api/types';
import { useI18n } from '../i18n/I18nContext';

interface SchemaFormProps {
  schema: ParameterDefinition[];
  values: Record<string, unknown>;
  providers: ProviderCatalogItem[];
  onChange: (name: string, value: unknown) => void;
}

function asDisplayString(val: unknown, fallback = ''): string {
  if (typeof val === 'string') return val;
  if (typeof val === 'number' || typeof val === 'boolean') return String(val);
  return fallback;
}

export function SchemaForm({ schema, values, providers, onChange }: SchemaFormProps) {
  const { t } = useI18n();

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {schema.map((field) => {
        const currentVal = values[field.name] ?? field.defaultValue ?? '';
        const fieldId = `param-${field.name}`;

        if (field.type === 'boolean') {
          return (
            <label
              key={field.name}
              htmlFor={fieldId}
              style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 'var(--text-sm)' }}
            >
              <input
                id={fieldId}
                type="checkbox"
                checked={Boolean(currentVal)}
                onChange={(e) => onChange(field.name, e.target.checked)}
              />
              <span>{field.label}</span>
            </label>
          );
        }

        if (field.type === 'select') {
          return (
            <div key={field.name} className="field-group">
              <label className="field-label" htmlFor={fieldId}>
                {field.label}
              </label>
              <select
                id={fieldId}
                className="select"
                value={asDisplayString(currentVal)}
                onChange={(e) => onChange(field.name, e.target.value)}
              >
                {(field.options ?? []).map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          );
        }

        if (field.type === 'model') {
          const providerKey = field.ui?.providerField ?? 'provider';
          const selectedProviderId = asDisplayString(values[providerKey], 'gemini');
          const provider = providers.find((p) => p.id === selectedProviderId);
          const models = provider?.models ?? [];
          const selectedModelObj = models.find((m) => m.id === asDisplayString(currentVal));

          return (
            <div key={field.name} className="field-group">
              <label className="field-label" htmlFor={fieldId}>
                {field.label}
              </label>
              <select
                id={fieldId}
                className="select"
                value={asDisplayString(currentVal)}
                onChange={(e) => onChange(field.name, e.target.value)}
              >
                {models.map((m) => (
                  <option key={m.id} value={m.id} disabled={!m.policy.allowed}>
                    {m.displayName}
                    {!m.policy.allowed ? ` — ${m.policy.reason}` : ''}
                  </option>
                ))}
              </select>
              {selectedModelObj && !selectedModelObj.policy.allowed && (
                <div className="error-inline">
                  {t('inspector.modelBlocked', { reason: selectedModelObj.policy.reason })}
                </div>
              )}
              {field.ui?.helpText && <span className="field-help">{field.ui.helpText}</span>}
            </div>
          );
        }

        if (field.type === 'textarea' || field.type === 'json') {
          const strValue =
            typeof currentVal === 'string' ? currentVal : JSON.stringify(currentVal ?? {}, null, 2);
          return (
            <div key={field.name} className="field-group">
              <label className="field-label" htmlFor={fieldId}>
                {field.label}
              </label>
              <textarea
                id={fieldId}
                className="textarea"
                rows={field.ui?.rows ?? 3}
                placeholder={field.ui?.placeholder}
                value={strValue}
                onChange={(e) => {
                  const raw = e.target.value;
                  if (field.type === 'json') {
                    try {
                      onChange(field.name, JSON.parse(raw) as unknown);
                    } catch {
                      onChange(field.name, raw);
                    }
                  } else {
                    onChange(field.name, raw);
                  }
                }}
              />
              {field.ui?.helpText && <span className="field-help">{field.ui.helpText}</span>}
            </div>
          );
        }

        if (field.type === 'number') {
          return (
            <div key={field.name} className="field-group">
              <label className="field-label" htmlFor={fieldId}>
                {field.label}
              </label>
              <input
                id={fieldId}
                type="number"
                className="input"
                min={field.validation?.min}
                max={field.validation?.max}
                step="any"
                value={currentVal === '' ? '' : Number(currentVal)}
                onChange={(e) =>
                  onChange(field.name, e.target.value === '' ? '' : Number(e.target.value))
                }
              />
            </div>
          );
        }

        return (
          <div key={field.name} className="field-group">
            <label className="field-label" htmlFor={fieldId}>
              {field.label}
            </label>
            <input
              id={fieldId}
              type="text"
              className="input"
              placeholder={field.ui?.placeholder}
              value={asDisplayString(currentVal)}
              onChange={(e) => onChange(field.name, e.target.value)}
            />
            {field.ui?.helpText && <span className="field-help">{field.ui.helpText}</span>}
          </div>
        );
      })}
    </div>
  );
}
