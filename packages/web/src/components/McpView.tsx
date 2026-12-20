import { useCallback, useEffect, useState } from 'react';
import { api } from '../api/client';
import type { McpServerInfo } from '../api/types';
import { useI18n } from '../i18n/I18nContext';
import { Icon } from './ui/Icon';
import { EmptyState, LoadingState, PageHeader, StatCard } from './ui/Primitives';

type ClientId = 'claude' | 'cursor' | 'codex';

interface ClientDefinition {
  id: ClientId;
  titleKey: string;
  descKey: string;
  fileName: string;
  language: 'json' | 'toml';
}

const CLIENTS: ClientDefinition[] = [
  {
    id: 'claude',
    titleKey: 'discover.clientClaude',
    descKey: 'discover.clientClaudeHint',
    fileName: 'claude_desktop_config.json',
    language: 'json',
  },
  {
    id: 'cursor',
    titleKey: 'discover.clientCursor',
    descKey: 'discover.clientCursorHint',
    fileName: 'mcp.json',
    language: 'json',
  },
  {
    id: 'codex',
    titleKey: 'discover.clientCodex',
    descKey: 'discover.clientCodexHint',
    fileName: 'config.toml',
    language: 'toml',
  },
];

function isMcpInfo(value: unknown): value is McpServerInfo {
  return (
    typeof value === 'object' &&
    value !== null &&
    Array.isArray((value as McpServerInfo).tools) &&
    typeof (value as McpServerInfo).toolCount === 'number'
  );
}

function buildSnippets(info: McpServerInfo | null) {
  const entryPath = info?.entryPath ?? '/ABS/PATH/TO/breefer_beacon/packages/mcp/dist/index.js';
  const apiUrl = info?.apiUrl ?? 'http://localhost:4000';
  const serverEntry = {
    command: info?.command ?? 'node',
    args: [entryPath],
    env: { BREEFER_API_URL: apiUrl },
  };
  const jsonSnippet = JSON.stringify({ mcpServers: { 'breefer-beacon': serverEntry } }, null, 2);
  const tomlSnippet = `[mcp_servers.breefer_beacon]
command = "${serverEntry.command}"
args = ["${entryPath}"]
env = { BREEFER_API_URL = "${apiUrl}" }`;
  return { jsonSnippet, tomlSnippet, entryPath, apiUrl };
}

export function McpView() {
  const { t } = useI18n();
  const [info, setInfo] = useState<McpServerInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [copied, setCopied] = useState<ClientId | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getAdminMcp();
      setInfo(isMcpInfo(res) ? res : null);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('mcp.loadError'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  const { jsonSnippet, tomlSnippet, entryPath, apiUrl } = buildSnippets(info);
  const snippetFor = (client: ClientDefinition) =>
    client.language === 'toml' ? tomlSnippet : jsonSnippet;

  const handleCopy = async (client: ClientDefinition) => {
    setError(null);
    setStatus(null);
    try {
      await navigator.clipboard.writeText(snippetFor(client));
      setCopied(client.id);
      window.setTimeout(() => setCopied((prev) => (prev === client.id ? null : prev)), 1600);
    } catch {
      setError(t('discover.copyFailed'));
    }
  };

  const handleDownload = (client: ClientDefinition) => {
    const text = snippetFor(client);
    const blob = new Blob([text], {
      type: client.language === 'toml' ? 'text/plain' : 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = client.fileName;
    link.click();
    URL.revokeObjectURL(url);
    setStatus(t('mcp.downloaded', { file: client.fileName }));
  };

  return (
    <div className="page-container">
      <PageHeader
        eyebrow={t('mcp.eyebrow')}
        title={t('mcp.title')}
        description={t('mcp.description')}
        actions={
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => void load()}
            disabled={loading}
          >
            <Icon name="refresh" size={13} />
            {t('common.refresh')}
          </button>
        }
      />

      {error && <div className="error-inline">{error}</div>}
      {status && <div className="success-inline">{status}</div>}

      {loading && !info ? (
        <div className="card">
          <LoadingState label={t('common.loading')} />
        </div>
      ) : !info ? (
        <div className="card">
          <EmptyState
            icon="mcp"
            title={t('mcp.unavailableTitle')}
            description={t('mcp.unavailableHint')}
          />
        </div>
      ) : (
        <>
          <div className="stat-grid">
            <StatCard
              label={t('mcp.tools')}
              value={info.toolCount}
              hint={t('mcp.toolsHint')}
              icon="mcp"
            />
            <StatCard
              label={t('mcp.transport')}
              value={info.transport}
              hint={`${t('mcp.protocol')} ${info.protocolVersion}`}
              icon="activity"
            />
            <StatCard
              label={t('mcp.entryStatus')}
              value={info.installed ? t('admin.installed') : t('admin.notFound')}
              hint={info.entryPath ?? t('mcp.entryPathHint')}
              icon="file"
              tone={info.installed ? 'success' : 'warning'}
            />
            <StatCard
              label={t('mcp.resources')}
              value={info.resources.length + info.resourceTemplates.length}
              hint={t('mcp.resourcesHint')}
              icon="database"
            />
          </div>

          <section className="card">
            <div className="card-header">
              <div>
                <h2 className="card-title">{t('mcp.connectionTitle')}</h2>
                <p className="card-subtitle">{t('mcp.connectionHint')}</p>
              </div>
              <span className="chip">stdio</span>
            </div>
            <dl className="detail-list">
              <div className="detail-row">
                <dt>{t('mcp.apiUrl')}</dt>
                <dd>{apiUrl}</dd>
              </div>
              <div className="detail-row">
                <dt>{t('mcp.entryPath')}</dt>
                <dd>{entryPath}</dd>
              </div>
              <div className="detail-row">
                <dt>{t('mcp.command')}</dt>
                <dd>
                  {info.command} {entryPath}
                </dd>
              </div>
            </dl>
          </section>

          <section className="card">
            <div className="card-header">
              <div>
                <h2 className="card-title">{t('discover.integrations')}</h2>
                <p className="card-subtitle">{t('discover.integrationsHint')}</p>
              </div>
            </div>
            <div className="connect-grid">
              {CLIENTS.map((client) => (
                <article key={client.id} className="connect-card">
                  <div className="connect-card-head">
                    <div>
                      <h4>{t(client.titleKey)}</h4>
                      <p>{t(client.descKey)}</p>
                    </div>
                    <span className="chip">{client.language.toUpperCase()}</span>
                  </div>
                  <pre className="connect-code">{snippetFor(client)}</pre>
                  <div className="connect-card-foot">
                    <span className="field-help">{t('discover.copyHint')}</span>
                    <div style={{ display: 'flex', gap: 4 }}>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => void handleCopy(client)}
                      >
                        {copied === client.id ? t('discover.copied') : t('discover.copy')}
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => handleDownload(client)}
                      >
                        <Icon name="download" size={12} />
                        {t('mcp.download')}
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </section>

          <section className="card">
            <div className="card-header">
              <div>
                <h2 className="card-title">{t('mcp.toolListTitle')}</h2>
                <p className="card-subtitle">
                  {t('mcp.toolListHint', { count: info.tools.length })}
                </p>
              </div>
            </div>
            <div className="mcp-tools">
              {info.tools.map((tool) => (
                <div key={tool.name} className="mcp-tool-row">
                  <code>{tool.name}</code>
                  <span>{tool.description}</span>
                </div>
              ))}
            </div>
          </section>

          <section className="card">
            <div className="card-header">
              <div>
                <h2 className="card-title">{t('mcp.resourceTitle')}</h2>
                <p className="card-subtitle">{t('mcp.resourceHint')}</p>
              </div>
            </div>
            <div className="mcp-tools">
              {info.resources.map((resource) => (
                <div key={resource.uri} className="mcp-tool-row">
                  <code>{resource.uri}</code>
                  <span>
                    <strong>{resource.name}</strong> — {resource.description}
                  </span>
                </div>
              ))}
              {info.resourceTemplates.map((template) => (
                <div key={template.uriTemplate} className="mcp-tool-row">
                  <code>{template.uriTemplate}</code>
                  <span>
                    <strong>{template.name}</strong> — {template.description}
                  </span>
                </div>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
