import { useEffect, useState } from 'react';
import { api } from '../api/client';
import type { WorkflowDefinition, WorkflowTemplateItem } from '../api/types';
import { useI18n } from '../i18n/I18nContext';
import { NodeIcon } from './NodeIcon';
import { EmptyState, PageHeader, Skeleton, SkeletonRows } from './ui/Primitives';

interface TemplatesViewProps {
  onCreated: (workflow: WorkflowDefinition) => void;
}

interface ConnectClient {
  id: string;
  titleKey: string;
  descKey: string;
  language: 'json' | 'toml';
  snippet: string;
}

const MCP_SERVERS_SNIPPET = `{
  "mcpServers": {
    "breefer-beacon": {
      "command": "node",
      "args": ["/ABS/PATH/TO/breefer_beacon/packages/mcp/dist/index.js"],
      "env": {
        "BREEFER_API_URL": "http://localhost:4000"
      }
    }
  }
}`;

const CODEX_SNIPPET = `[mcp_servers.breefer_beacon]
command = "node"
args = ["/ABS/PATH/TO/breefer_beacon/packages/mcp/dist/index.js"]
env = { BREEFER_API_URL = "http://localhost:4000" }`;

const CONNECT_CLIENTS: ConnectClient[] = [
  {
    id: 'claude',
    titleKey: 'discover.clientClaude',
    descKey: 'discover.clientClaudeHint',
    language: 'json',
    snippet: MCP_SERVERS_SNIPPET,
  },
  {
    id: 'cursor',
    titleKey: 'discover.clientCursor',
    descKey: 'discover.clientCursorHint',
    language: 'json',
    snippet: MCP_SERVERS_SNIPPET,
  },
  {
    id: 'codex',
    titleKey: 'discover.clientCodex',
    descKey: 'discover.clientCodexHint',
    language: 'toml',
    snippet: CODEX_SNIPPET,
  },
];

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : 'Unexpected error';
}

export function TemplatesView({ onCreated }: TemplatesViewProps) {
  const { t } = useI18n();
  const [templates, setTemplates] = useState<WorkflowTemplateItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    api
      .listTemplates()
      .then((res) => {
        if (!active) return;
        setTemplates(res.items);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setError(errorMessage(err));
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleUseTemplate = async (templateId: string) => {
    setBusyId(templateId);
    setError(null);
    try {
      const workflow = await api.createWorkflowFromTemplate(templateId);
      onCreated(workflow);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1600);
    } catch {
      setError(t('discover.copyFailed'));
    }
  };

  return (
    <div className="page-container discover-page">
      <PageHeader
        eyebrow={t('discover.eyebrow')}
        title={t('discover.title')}
        description={t('discover.subtitle')}
        actions={
          <div className="discover-stats" style={{ marginTop: 0 }}>
            <span className="stat-pill">
              {t('discover.statTemplates', { count: templates.length })}
            </span>
            <span className="stat-pill">{t('discover.statNodes')}</span>
            <span className="stat-pill">{t('discover.statMcp')}</span>
          </div>
        }
      />

      {error && <div className="error-inline">{error}</div>}

      <section className="discover-section">
        <div className="section-heading">
          <h3>{t('discover.templates')}</h3>
          <span>{t('discover.templatesHint')}</span>
        </div>

        {loading ? (
          <div className="template-grid" role="status" aria-live="polite">
            <span className="sr-only">{t('common.loading')}</span>
            {Array.from({ length: 6 }).map((_, index) => (
              <div key={index} className="template-card template-skeleton">
                <div className="template-card-top">
                  <Skeleton width={36} height={36} radius="9px" />
                  <Skeleton width={58} height={18} radius="999px" />
                </div>
                <Skeleton width="68%" height={16} />
                <div className="skeleton-stack" style={{ marginTop: 4 }}>
                  <Skeleton width="100%" height={11} />
                  <Skeleton width="86%" height={11} />
                </div>
                <SkeletonRows rows={2} />
                <div className="template-card-footer">
                  <Skeleton width={72} height={10} />
                  <Skeleton width={98} height={24} radius="6px" />
                </div>
              </div>
            ))}
          </div>
        ) : templates.length === 0 ? (
          <div className="card">
            <EmptyState
              icon="templates"
              title={t('discover.noTemplatesTitle')}
              description={t('discover.noTemplatesHint')}
            />
          </div>
        ) : (
          <div className="template-grid">
            {templates.map((template) => (
              <article key={template.id} className="template-card">
                <div className="template-card-top">
                  <span className="node-icon-badge">
                    <NodeIcon icon={template.icon} size={18} />
                  </span>
                  <span className="chip">{template.category}</span>
                </div>
                <h4>{template.name}</h4>
                <p>{template.description}</p>
                <div className="tag-row">
                  {template.tags.map((tag) => (
                    <span key={tag} className="tag">
                      {tag}
                    </span>
                  ))}
                </div>
                <ol className="template-steps">
                  {template.steps.map((step) => (
                    <li key={step.id}>
                      <span className="step-dot" aria-hidden="true" />
                      <span>{step.name}</span>
                    </li>
                  ))}
                </ol>
                <div className="template-card-footer">
                  <span className="meta-text">
                    {t('discover.nodeCount', { count: template.nodeCount })}
                  </span>
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    disabled={busyId === template.id}
                    onClick={() => void handleUseTemplate(template.id)}
                  >
                    {busyId === template.id ? t('common.loading') : t('discover.useTemplate')}
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="discover-section connect-section">
        <div className="section-heading">
          <h3>{t('discover.integrations')}</h3>
          <span>{t('discover.integrationsHint')}</span>
        </div>
        <div className="connect-grid">
          {CONNECT_CLIENTS.map((client) => (
            <article key={client.id} className="connect-card">
              <div className="connect-card-head">
                <div>
                  <h4>{t(client.titleKey)}</h4>
                  <p>{t(client.descKey)}</p>
                </div>
                <span className="chip">{client.language.toUpperCase()}</span>
              </div>
              <pre className="connect-code">{client.snippet}</pre>
              <div className="connect-card-foot">
                <span className="field-help">{t('discover.copyHint')}</span>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => void handleCopy(client.id, client.snippet)}
                >
                  {copiedId === client.id ? t('discover.copied') : t('discover.copy')}
                </button>
              </div>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
