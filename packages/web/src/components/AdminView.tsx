import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api/client';
import type { AdminSystemInfo, BackupSnapshot } from '../api/types';
import { useI18n } from '../i18n/I18nContext';
import type { ViewId } from '../navigation';
import { formatBytes, formatUptime } from '../utils/format';
import { Icon } from './ui/Icon';
import { LoadingState, PageHeader, StatCard } from './ui/Primitives';

interface AdminViewProps {
  onNavigate: (view: ViewId) => void;
}

function isSystemInfo(value: unknown): value is AdminSystemInfo {
  return (
    typeof value === 'object' &&
    value !== null &&
    'counts' in value &&
    typeof (value as AdminSystemInfo).memory === 'object'
  );
}

function isBackupSnapshot(value: unknown): value is BackupSnapshot {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Partial<BackupSnapshot>;
  return (
    candidate.format === 'breefer.backup/v1' &&
    Array.isArray(candidate.workflows) &&
    Array.isArray(candidate.customNodes)
  );
}

export function AdminView({ onNavigate }: AdminViewProps) {
  const { t, formatDate } = useI18n();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [system, setSystem] = useState<AdminSystemInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [pendingBackup, setPendingBackup] = useState<BackupSnapshot | null>(null);
  const [pendingName, setPendingName] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getAdminSystem();
      setSystem(isSystemInfo(res) ? res : null);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('admin.loadError'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleDownloadBackup = async () => {
    setBusy('backup');
    setError(null);
    setStatus(null);
    setWarnings([]);
    try {
      const snapshot = await api.downloadAdminBackup();
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      if (typeof URL.createObjectURL === 'function') {
        const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `breefer-backup-${stamp}.json`;
        link.click();
        URL.revokeObjectURL(url);
      }
      setStatus(
        t('admin.backupDownloaded', {
          workflows: snapshot.workflows?.length ?? 0,
          customNodes: snapshot.customNodes?.length ?? 0,
        }),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : t('admin.backupFailed'));
    } finally {
      setBusy(null);
    }
  };

  const handleFileSelected = async (file: File) => {
    setError(null);
    setStatus(null);
    setWarnings([]);
    try {
      const parsed = JSON.parse(await file.text()) as unknown;
      if (!isBackupSnapshot(parsed)) {
        setError(t('admin.invalidBackup'));
        setPendingBackup(null);
        setPendingName('');
        return;
      }
      setPendingBackup(parsed);
      setPendingName(file.name);
    } catch {
      setError(t('admin.invalidBackup'));
      setPendingBackup(null);
      setPendingName('');
    }
  };

  const handleRestore = async () => {
    if (!pendingBackup) return;
    setBusy('restore');
    setError(null);
    setStatus(null);
    setWarnings([]);
    try {
      const result = await api.restoreAdminBackup(pendingBackup);
      setStatus(
        t('admin.restoreDone', {
          workflows: result.restored.workflows,
          customNodes: result.restored.customNodes,
        }),
      );
      setWarnings(result.warnings ?? []);
      setPendingBackup(null);
      setPendingName('');
      if (fileInputRef.current) fileInputRef.current.value = '';
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('admin.restoreFailed'));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="page-container">
      <PageHeader
        eyebrow={t('admin.eyebrow')}
        title={t('admin.title')}
        description={t('admin.description')}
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
            <button type="button" className="btn btn-sm" onClick={() => onNavigate('mcp')}>
              <Icon name="mcp" size={13} />
              {t('nav.mcp')}
            </button>
          </>
        }
      />

      {error && <div className="error-inline">{error}</div>}
      {status && <div className="success-inline">{status}</div>}
      {warnings.length > 0 && (
        <div className="notice-inline">
          <strong>{t('admin.restoreWarnings')}</strong>
          {warnings.map((warning) => (
            <span key={warning}>{warning}</span>
          ))}
        </div>
      )}

      {loading && !system ? (
        <div className="card">
          <LoadingState label={t('common.loading')} />
        </div>
      ) : !system ? (
        <div className="card">{t('admin.unavailable')}</div>
      ) : (
        <>
          <div className="stat-grid">
            <StatCard
              label={t('admin.status')}
              value={system.status === 'ok' ? t('admin.healthy') : system.status}
              hint={`v${system.version}`}
              icon="activity"
            />
            <StatCard
              label={t('overview.uptime')}
              value={formatUptime(system.uptimeSeconds)}
              {...(system.startedAt
                ? { hint: t('admin.startedAt', { date: formatDate(system.startedAt) }) }
                : {})}
              icon="clock"
            />
            <StatCard
              label={t('overview.memory')}
              value={formatBytes(system.memory.rssBytes)}
              hint={`${formatBytes(system.memory.heapUsedBytes)} heap · ${formatBytes(system.memory.heapTotalBytes)} total`}
              icon="cpu"
            />
            <StatCard
              label={t('overview.database')}
              value={formatBytes(system.storage.dbSizeBytes)}
              hint={system.storage.driver}
              icon="database"
            />
            <StatCard
              label={t('admin.scheduler')}
              value={system.scheduler.enabled ? t('common.enabled') : t('common.disabled')}
              icon="zap"
              tone={system.scheduler.enabled ? 'success' : 'warning'}
            />
            <StatCard
              label={t('overview.workflows')}
              value={system.counts.workflows}
              hint={t('admin.countsHint', {
                runs: system.counts.runs,
                credentials: system.counts.credentials,
              })}
              icon="workflow"
            />
          </div>

          <div className="overview-grid">
            <div className="stack">
              <section className="card">
                <div className="card-header">
                  <div>
                    <h2 className="card-title">{t('admin.systemTitle')}</h2>
                    <p className="card-subtitle">{t('admin.systemHint')}</p>
                  </div>
                </div>
                <dl className="detail-list">
                  <div className="detail-row">
                    <dt>{t('admin.runtime')}</dt>
                    <dd>
                      Node {system.runtime.node} · {system.runtime.platform}/{system.runtime.arch} ·
                      PID {system.runtime.pid}
                    </dd>
                  </div>
                  <div className="detail-row">
                    <dt>{t('admin.hostMemory')}</dt>
                    <dd>
                      {formatBytes(system.host.freeMemoryBytes)} free /{' '}
                      {formatBytes(system.host.totalMemoryBytes)} total · load{' '}
                      {system.host.loadAverage.map((value) => value.toFixed(2)).join(', ')}
                    </dd>
                  </div>
                  <div className="detail-row">
                    <dt>{t('admin.dbPath')}</dt>
                    <dd>{system.storage.dbPath ?? '—'}</dd>
                  </div>
                  <div className="detail-row">
                    <dt>{t('admin.policyPath')}</dt>
                    <dd>
                      {system.storage.policyPath ?? '—'} (
                      {formatBytes(system.storage.policySizeBytes)})
                    </dd>
                  </div>
                  <div className="detail-row">
                    <dt>{t('admin.catalog')}</dt>
                    <dd>
                      {system.counts.nodes} nodes · {system.counts.providers} providers ·{' '}
                      {system.counts.templates} templates · {system.counts.customNodes} custom
                    </dd>
                  </div>
                  <div className="detail-row">
                    <dt>{t('admin.mcpEntry')}</dt>
                    <dd>
                      {system.mcp.installed ? t('admin.installed') : t('admin.notFound')}
                      {system.mcp.entryPath ? ` · ${system.mcp.entryPath}` : ''}
                    </dd>
                  </div>
                </dl>
              </section>

              <section className="card">
                <div className="card-header">
                  <div>
                    <h2 className="card-title">{t('admin.quickLinks')}</h2>
                  </div>
                </div>
                <div className="quick-actions">
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => onNavigate('credentials')}
                  >
                    <Icon name="credentials" size={13} />
                    {t('nav.credentials')}
                  </button>
                  <button type="button" className="btn btn-sm" onClick={() => onNavigate('policy')}>
                    <Icon name="policy" size={13} />
                    {t('nav.policy')}
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => onNavigate('providers')}
                  >
                    <Icon name="providers" size={13} />
                    {t('nav.providers')}
                  </button>
                  <button type="button" className="btn btn-sm" onClick={() => onNavigate('mcp')}>
                    <Icon name="mcp" size={13} />
                    {t('nav.mcp')}
                  </button>
                </div>
              </section>
            </div>

            <div className="stack">
              <section className="card">
                <div className="card-header">
                  <div>
                    <h2 className="card-title">{t('admin.backupTitle')}</h2>
                    <p className="card-subtitle">{t('admin.backupHint')}</p>
                  </div>
                </div>
                <div className="backup-actions">
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    disabled={busy === 'backup'}
                    onClick={() => void handleDownloadBackup()}
                  >
                    <Icon name="download" size={13} />
                    {busy === 'backup' ? t('admin.exporting') : t('admin.downloadBackup')}
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={busy === 'restore'}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <Icon name="upload" size={13} />
                    {t('admin.selectBackup')}
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".json,application/json"
                    className="sr-only"
                    aria-label={t('admin.selectBackup')}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void handleFileSelected(file);
                    }}
                  />
                </div>
                <p className="field-help" style={{ marginTop: 8 }}>
                  {t('admin.credentialsNote')}
                </p>

                {pendingBackup && (
                  <div className="notice-inline" style={{ marginTop: 10 }}>
                    <strong>
                      {t('admin.pendingBackup', { file: pendingName || 'backup.json' })}
                    </strong>
                    <span>
                      {t('admin.pendingSummary', {
                        workflows: pendingBackup.workflows.length,
                        customNodes: pendingBackup.customNodes.length,
                        rules: pendingBackup.modelPolicy?.rules.length ?? 0,
                      })}
                    </span>
                    <div className="quick-actions" style={{ marginTop: 4 }}>
                      <button
                        type="button"
                        className="btn btn-sm btn-danger"
                        disabled={busy === 'restore'}
                        onClick={() => void handleRestore()}
                      >
                        {busy === 'restore' ? t('admin.restoring') : t('admin.confirmRestore')}
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => {
                          setPendingBackup(null);
                          setPendingName('');
                          if (fileInputRef.current) fileInputRef.current.value = '';
                        }}
                      >
                        {t('common.cancel')}
                      </button>
                    </div>
                  </div>
                )}
              </section>

              <section className="card">
                <div className="card-header">
                  <div>
                    <h2 className="card-title">{t('admin.restoreNotesTitle')}</h2>
                  </div>
                </div>
                <div className="health-list">
                  <span className="field-help">{t('admin.restoreNoteWorkflows')}</span>
                  <span className="field-help">{t('admin.restoreNoteCustomNodes')}</span>
                  <span className="field-help">{t('admin.restoreNotePolicy')}</span>
                  <span className="field-help">{t('admin.restoreNoteCredentials')}</span>
                </div>
              </section>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
