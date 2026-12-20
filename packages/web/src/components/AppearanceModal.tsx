import { useEffect } from 'react';
import {
  ACCENT_PRESETS,
  DEFAULT_UI_SETTINGS,
  type AccentPreset,
  type AccentPresetDefinition,
  type CanvasPattern,
  type Density,
  type FontScale,
  type NodeShape,
  type UiSettings,
} from '../ui-settings';
import { useI18n } from '../i18n/I18nContext';
import { NodeIcon } from './NodeIcon';

interface AppearanceModalProps {
  open: boolean;
  settings: UiSettings;
  theme: 'light' | 'dark';
  onThemeChange: (theme: 'light' | 'dark') => void;
  onChange: (next: UiSettings) => void;
  onClose: () => void;
}

const CANVAS_OPTIONS: CanvasPattern[] = ['dots', 'grid', 'blueprint', 'plain'];
const SHAPE_OPTIONS: NodeShape[] = ['rounded', 'soft', 'sharp'];
const DENSITY_OPTIONS: Density[] = ['cozy', 'compact'];
const FONT_OPTIONS: FontScale[] = ['sm', 'md', 'lg'];

export function AppearanceModal({
  open,
  settings,
  theme,
  onThemeChange,
  onChange,
  onClose,
}: AppearanceModalProps) {
  const { t } = useI18n();
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const accentEntries = Object.entries(ACCENT_PRESETS) as Array<
    [AccentPreset, AccentPresetDefinition]
  >;
  const previewSwatch = settings.customAccent ?? ACCENT_PRESETS[settings.accent].swatch;

  const update = <K extends keyof UiSettings>(key: K, value: UiSettings[K]) => {
    onChange({ ...settings, [key]: value });
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={t('appearance.title')}
      onClick={onClose}
    >
      <div className="modal-dialog appearance-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="panel-header">
          <span>{t('appearance.title')}</span>
          <button type="button" className="btn btn-sm" onClick={onClose}>
            {t('common.close')}
          </button>
        </div>
        <div className="appearance-body">
          <p className="appearance-subtitle">{t('appearance.subtitle')}</p>

          <div className="appearance-layout">
            <div className="appearance-controls">
              <div className="appearance-section">
                <div className="appearance-title">{t('appearance.theme')}</div>
                <div className="segmented">
                  <button
                    type="button"
                    className={`segmented-btn${theme === 'light' ? ' active' : ''}`}
                    onClick={() => onThemeChange('light')}
                  >
                    {t('theme.light')}
                  </button>
                  <button
                    type="button"
                    className={`segmented-btn${theme === 'dark' ? ' active' : ''}`}
                    onClick={() => onThemeChange('dark')}
                  >
                    {t('theme.dark')}
                  </button>
                </div>
              </div>

              <div className="appearance-section">
                <div className="appearance-title">{t('appearance.accent')}</div>
                <div className="swatch-grid">
                  {accentEntries.map(([id, preset]) => {
                    const active = settings.accent === id && !settings.customAccent;
                    return (
                      <button
                        key={id}
                        type="button"
                        className={`swatch-btn${active ? ' active' : ''}`}
                        onClick={() => onChange({ ...settings, accent: id, customAccent: null })}
                        aria-pressed={active}
                      >
                        <span
                          className="swatch-dot"
                          style={{ background: preset.swatch }}
                          aria-hidden="true"
                        />
                        <span>{t(preset.labelKey)}</span>
                      </button>
                    );
                  })}
                </div>
                <div className="custom-accent-row">
                  <input
                    type="color"
                    className="color-input"
                    aria-label={t('appearance.customAccent')}
                    value={previewSwatch}
                    onChange={(e) => onChange({ ...settings, customAccent: e.target.value })}
                  />
                  <span className="field-help">
                    {settings.customAccent
                      ? t('appearance.customAccentSet', { color: settings.customAccent })
                      : t('appearance.customAccentHint')}
                  </span>
                  {settings.customAccent && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => onChange({ ...settings, customAccent: null })}
                    >
                      {t('appearance.usePreset')}
                    </button>
                  )}
                </div>
              </div>

              <div className="appearance-section">
                <div className="appearance-title">{t('appearance.canvas')}</div>
                <div className="segmented wrap">
                  {CANVAS_OPTIONS.map((option) => (
                    <button
                      key={option}
                      type="button"
                      className={`segmented-btn${settings.canvas === option ? ' active' : ''}`}
                      onClick={() => update('canvas', option)}
                    >
                      {t(`canvasStyle.${option}`)}
                    </button>
                  ))}
                </div>
              </div>

              <div className="appearance-section">
                <div className="appearance-title">{t('appearance.nodeShape')}</div>
                <div className="segmented wrap">
                  {SHAPE_OPTIONS.map((option) => (
                    <button
                      key={option}
                      type="button"
                      className={`segmented-btn${settings.nodeShape === option ? ' active' : ''}`}
                      onClick={() => update('nodeShape', option)}
                    >
                      {t(`nodeShape.${option}`)}
                    </button>
                  ))}
                </div>
              </div>

              <div className="appearance-section">
                <div className="appearance-title">{t('appearance.density')}</div>
                <div className="segmented">
                  {DENSITY_OPTIONS.map((option) => (
                    <button
                      key={option}
                      type="button"
                      className={`segmented-btn${settings.density === option ? ' active' : ''}`}
                      onClick={() => update('density', option)}
                    >
                      {t(`density.${option}`)}
                    </button>
                  ))}
                </div>
              </div>

              <div className="appearance-section">
                <div className="appearance-title">{t('appearance.fontScale')}</div>
                <div className="segmented">
                  {FONT_OPTIONS.map((option) => (
                    <button
                      key={option}
                      type="button"
                      className={`segmented-btn${settings.fontScale === option ? ' active' : ''}`}
                      onClick={() => update('fontScale', option)}
                    >
                      {t(`fontSize.${option}`)}
                    </button>
                  ))}
                </div>
              </div>

              <label className="appearance-toggle">
                <input
                  type="checkbox"
                  checked={settings.motion}
                  onChange={(e) => update('motion', e.target.checked)}
                />
                <span>
                  <strong>{t('appearance.motion')}</strong>
                  <span className="field-help">{t('appearance.motionHint')}</span>
                </span>
              </label>

              <div className="appearance-actions">
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => onChange({ ...DEFAULT_UI_SETTINGS })}
                >
                  {t('appearance.reset')}
                </button>
                <button type="button" className="btn btn-sm btn-primary" onClick={onClose}>
                  {t('appearance.done')}
                </button>
              </div>
            </div>

            <div className="appearance-preview" data-canvas={settings.canvas}>
              <div className="appearance-title">{t('appearance.preview')}</div>
              <div className="preview-canvas">
                <div className="preview-node cat-llm">
                  <span className="node-icon-badge">
                    <NodeIcon icon="sparkles" size={14} />
                  </span>
                  <div className="node-title-block">
                    <span className="node-title">AI Summarizer</span>
                    <span className="node-category">LLM</span>
                  </div>
                </div>
                <div className="preview-node cat-logic">
                  <span className="node-icon-badge">
                    <NodeIcon icon="git-branch" size={14} />
                  </span>
                  <div className="node-title-block">
                    <span className="node-title">Urgent?</span>
                    <span className="node-category">Logic/Flow</span>
                  </div>
                </div>
                <div className="preview-actions">
                  <button type="button" className="btn btn-sm btn-primary">
                    {t('workflow.run')}
                  </button>
                  <button type="button" className="btn btn-sm">
                    {t('workflow.save')}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
