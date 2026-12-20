import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { RunsView } from '../components/RunsView';
import { SchemaForm } from '../components/SchemaForm';
import { I18nProvider } from '../i18n/I18nContext';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const now = '2026-01-01T00:00:00.000Z';

const adminSystem = {
  status: 'ok',
  version: '0.1.0',
  timestamp: now,
  startedAt: now,
  uptimeSeconds: 3661,
  runtime: { node: 'v22.0.0', platform: 'linux', arch: 'x64', pid: 42 },
  memory: {
    rssBytes: 64 * 1024 * 1024,
    heapUsedBytes: 20 * 1024 * 1024,
    heapTotalBytes: 40 * 1024 * 1024,
    externalBytes: 4096,
  },
  host: {
    totalMemoryBytes: 512 * 1024 * 1024,
    freeMemoryBytes: 200 * 1024 * 1024,
    loadAverage: [0.1, 0.2, 0.3],
  },
  storage: {
    driver: 'sqlite',
    dbPath: '/data/breefer.db',
    dbSizeBytes: 1024 * 1024,
    policyPath: '/config/model-policy.yaml',
    policySizeBytes: 512,
  },
  scheduler: { enabled: true },
  counts: {
    workflows: 3,
    runs: 7,
    credentials: 2,
    customNodes: 1,
    nodes: 13,
    providers: 5,
    templates: 6,
  },
  mcp: { entryPath: '/app/packages/mcp/dist/index.js', installed: true },
};

const providers = {
  items: [
    {
      id: 'gemini',
      name: 'Google Gemini',
      credentialType: 'gemini_api_key',
      models: [
        {
          id: 'gemini-2.5-flash',
          displayName: 'Gemini 2.5 Flash',
          contextWindow: 1_048_576,
          maxOutputTokens: 65_536,
          inputCostPer1MTokensUsd: 0.15,
          outputCostPer1MTokensUsd: 0.6,
          policy: { allowed: true, ruleId: 'default-action', reason: 'Allowed by default' },
        },
        {
          id: 'gemini-1.0-pro',
          displayName: 'Gemini 1.0 Pro',
          contextWindow: 32_768,
          maxOutputTokens: 8_192,
          inputCostPer1MTokensUsd: 0.5,
          outputCostPer1MTokensUsd: 1.5,
          policy: { allowed: false, ruleId: 'deny-legacy', reason: 'Legacy model disabled' },
        },
      ],
    },
  ],
};

const nodes = {
  items: [
    {
      id: 'breefer.manualTrigger',
      name: 'Manual Trigger',
      version: '0.1.0',
      category: 'Triggers',
      icon: 'play',
      description: 'Starts a workflow manually',
      inputs: [],
      outputs: [{ name: 'main', type: 'json' }],
      parameters: [],
      credentials: [],
    },
    {
      id: 'breefer.httpRequest',
      name: 'HTTP Request',
      version: '0.1.0',
      category: 'HTTP/API',
      icon: 'globe',
      description: 'Calls an HTTP endpoint',
      inputs: [{ name: 'main', type: 'json' }],
      outputs: [{ name: 'main', type: 'json' }],
      parameters: [],
      credentials: [],
    },
  ],
};

const workflow = {
  id: 'wf-1',
  name: 'Daily Digest',
  description: 'Test workflow',
  version: 2,
  nodes: [
    {
      id: 't1',
      type: 'breefer.manualTrigger',
      name: 'Manual Trigger',
      position: { x: 80, y: 80 },
      parameters: {},
    },
  ],
  edges: [],
  settings: {},
  createdAt: now,
  updatedAt: now,
};

const run = {
  id: 'run-1',
  workflowId: 'wf-1',
  workflowName: 'Daily Digest',
  workflowVersion: 2,
  correlationId: 'corr-1',
  status: 'completed',
  mode: 'manual',
  startedAt: now,
  finishedAt: now,
  durationMs: 1234,
  totalTokens: 100,
  totalCostUsd: 0.01,
  nodeExecutions: [
    {
      id: 'ne-1',
      nodeId: 'node-1',
      nodeType: 'breefer.httpRequest',
      nodeName: 'Fetch feed',
      status: 'completed',
      attempt: 1,
      startedAt: now,
      durationMs: 500,
      input: { url: 'https://example.local/feed' },
      output: { ok: true },
    },
  ],
};

const policy = {
  version: 1,
  defaultAction: 'allow',
  rules: [
    {
      id: 'deny-legacy',
      effect: 'deny',
      provider: 'gemini',
      model: 'gemini-1.0-pro',
      reason: 'Legacy model disabled',
    },
  ],
};

const templates = {
  items: [
    {
      id: 'ai-daily-digest',
      name: 'AI Daily Digest',
      description: 'Schedule a digest from RSS',
      category: 'AI',
      icon: 'newspaper',
      tags: ['ai'],
      nodeCount: 3,
      edgeCount: 2,
      steps: [{ id: 's1', name: 'Schedule', type: 'breefer.scheduleTrigger' }],
    },
  ],
};

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function installFetchRouter() {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url =
      typeof input === 'string' ? input : input instanceof Request ? input.url : input.href;
    const method = (init?.method ?? 'GET').toUpperCase();

    if (method === 'POST' && url === '/api/policies/models/simulate') {
      return jsonResponse({
        allowed: false,
        ruleId: 'deny-legacy',
        reason: 'Blocked by test policy',
        usedDraft: true,
        evaluated: {
          provider: 'gemini',
          model: 'gemini-2.5-flash',
          workflowId: '*',
          defaultAction: 'allow',
          ruleCount: 1,
        },
      });
    }
    if (url.startsWith('/api/policies/models')) return jsonResponse(policy);
    if (url.startsWith('/api/admin/system')) return jsonResponse(adminSystem);
    if (url.startsWith('/api/admin/mcp')) {
      return jsonResponse({
        protocolVersion: '2024-11-05',
        transport: 'stdio',
        entryPath: '/app/packages/mcp/dist/index.js',
        installed: true,
        command: 'node',
        apiUrl: 'http://localhost:4000',
        toolCount: 32,
        tools: [{ name: 'breefer_health', description: 'Calls GET /api/health' }],
        resources: [
          {
            uri: 'breefer://nodes',
            name: 'Node catalog',
            description: 'All nodes',
            mimeType: 'application/json',
          },
        ],
        resourceTemplates: [],
      });
    }
    if (url.startsWith('/api/health')) return jsonResponse({ status: 'ok', version: '0.1.0' });
    if (url.startsWith('/api/catalog/nodes')) return jsonResponse(nodes);
    if (url.startsWith('/api/catalog/providers')) return jsonResponse(providers);
    if (url.startsWith('/api/catalog/credentials')) return jsonResponse({ items: [] });
    if (url.startsWith('/api/templates')) return jsonResponse(templates);
    if (url.startsWith('/api/custom-nodes')) return jsonResponse({ items: [] });
    if (url.startsWith('/api/credentials')) {
      return jsonResponse({ items: [], total: 0, limit: 50, offset: 0 });
    }
    if (url.startsWith('/api/audit-logs')) {
      return jsonResponse({ items: [], total: 0, limit: 10, offset: 0 });
    }
    if (url.startsWith('/api/analytics/costs')) {
      return jsonResponse({
        totalRunsSampled: 7,
        totalTokens: 12345,
        totalCostUsd: 0.42,
        byWorkflow: [
          {
            workflowId: 'wf-1',
            workflowName: 'Daily Digest',
            runs: 7,
            tokens: 12345,
            costUsd: 0.42,
            avgDurationMs: 1200,
          },
        ],
        byModel: [
          {
            provider: 'gemini',
            model: 'gemini-2.5-flash',
            calls: 7,
            tokens: 12345,
            costUsd: 0.42,
            avgLatencyMs: 800,
          },
        ],
      });
    }
    if (url.startsWith('/api/runs')) {
      return jsonResponse({ items: [run], total: 7, limit: 15, offset: 0 });
    }
    if (url.includes('/versions')) {
      return jsonResponse({ items: [], total: 0, limit: 25, offset: 0 });
    }
    if (url.startsWith('/api/workflows')) {
      return jsonResponse({ items: [workflow], total: 3, limit: 100, offset: 0 });
    }
    return jsonResponse({ items: [], total: 0, limit: 50, offset: 0 });
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('@breefer/web', () => {
  it('renders localized UI and switches to Arabic RTL cleanly', async () => {
    installFetchRouter();

    render(
      <I18nProvider>
        <App />
      </I18nProvider>,
    );

    expect(screen.getByText('Breefer Beacon')).toBeInTheDocument();
    expect(document.documentElement.dir).toBe('ltr');

    const langSelect = screen.getByLabelText('Language');
    expect(within(langSelect).getByRole('option', { name: /English/ })).toBeInTheDocument();
    expect(within(langSelect).getByRole('option', { name: /العربية/ })).toBeInTheDocument();
    fireEvent.change(langSelect, { target: { value: 'ar' } });
    expect(document.documentElement.dir).toBe('rtl');
    expect(screen.getByText('بريفير بيكون')).toBeInTheDocument();

    fireEvent.change(langSelect, { target: { value: 'en' } });
    expect(document.documentElement.dir).toBe('ltr');
  });

  it('renders SchemaForm and disables models blocked by workspace policy with inline reason', () => {
    render(
      <I18nProvider>
        <SchemaForm
          schema={[
            {
              name: 'model',
              label: 'Model',
              type: 'model',
              required: true,
              ui: { providerField: 'provider' },
            },
          ]}
          values={{ provider: 'gemini', model: 'gemini-1.0-pro' }}
          providers={[
            {
              id: 'gemini',
              name: 'Google Gemini',
              credentialType: 'gemini_api_key',
              models: [
                {
                  id: 'gemini-2.5-flash',
                  displayName: 'Gemini 2.5 Flash',
                  contextWindow: 1_000_000,
                  maxOutputTokens: 65_536,
                  policy: { allowed: true, ruleId: 'allow-1', reason: 'Approved' },
                },
                {
                  id: 'gemini-1.0-pro',
                  displayName: 'Gemini 1.0 Pro',
                  contextWindow: 32_768,
                  maxOutputTokens: 8_192,
                  policy: {
                    allowed: false,
                    ruleId: 'deny-legacy',
                    reason: 'Deprecated model disabled by default workspace policy',
                  },
                },
              ],
            },
          ]}
          onChange={() => {}}
        />
      </I18nProvider>,
    );

    const blockedOption = screen.getByRole<HTMLOptionElement>('option', {
      name: /Gemini 1\.0 Pro/i,
    });
    expect(blockedOption.disabled).toBe(true);
    expect(
      screen.getByText(/Disabled by workspace policy: Deprecated model disabled/i),
    ).toBeInTheDocument();
  });

  it('renders real overview metrics and navigates to providers and the policy simulator', async () => {
    const fetchMock = installFetchRouter();
    render(
      <I18nProvider>
        <App />
      </I18nProvider>,
    );

    expect(await screen.findByRole('heading', { name: 'Workspace overview' })).toBeInTheDocument();
    expect(await screen.findByText('12,345')).toBeInTheDocument();
    expect((await screen.findAllByText('Daily Digest')).length).toBeGreaterThan(0);
    expect(screen.getByRole('heading', { name: 'Workspace readiness' })).toBeInTheDocument();
    expect(screen.getByText('4 of 4 ready')).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Memory' })).toBeInTheDocument();

    const nav = screen.getByRole('navigation', { name: 'Primary navigation' });
    fireEvent.click(within(nav).getByRole('button', { name: /Providers/ }));
    expect(await screen.findByRole('heading', { name: 'Providers & models' })).toBeInTheDocument();
    expect(await screen.findByText('Google Gemini')).toBeInTheDocument();
    expect(screen.getByText('Gemini 2.5 Flash')).toBeInTheDocument();

    fireEvent.click(within(nav).getByRole('button', { name: /Model Policy/i }));
    expect(await screen.findByText('Policy simulator')).toBeInTheDocument();
    await waitFor(() => {
      expect(document.getElementById('sim-model')).toHaveValue('gemini-2.5-flash');
    });
    fireEvent.click(screen.getByRole('button', { name: 'Simulate decision' }));
    expect(
      await screen.findByText('Blocked by test policy', {}, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect(
      fetchMock.mock.calls.some(([callInput, init]) => {
        const callUrl =
          typeof callInput === 'string'
            ? callInput
            : callInput instanceof Request
              ? callInput.url
              : callInput.href;
        return callUrl === '/api/policies/models/simulate' && init?.method === 'POST';
      }),
    ).toBe(true);
  });

  it('searches the node library and adds a node to the editor canvas', async () => {
    installFetchRouter();
    render(
      <I18nProvider>
        <App />
      </I18nProvider>,
    );

    const nav = screen.getByRole('navigation', { name: 'Primary navigation' });
    fireEvent.click(within(nav).getByRole('button', { name: /Workflows/ }));
    const paletteInput = await screen.findByLabelText('Search nodes or actions...');
    const paletteSection = paletteInput.closest('.palette-section') as HTMLElement;
    await waitFor(() => {
      expect(within(paletteSection).getByText('HTTP Request')).toBeInTheDocument();
    });

    fireEvent.change(paletteInput, { target: { value: 'HTTP' } });
    await waitFor(() => {
      expect(within(paletteSection).queryByText('Manual Trigger')).not.toBeInTheDocument();
      expect(within(paletteSection).getByText('HTTP Request')).toBeInTheDocument();
    });

    fireEvent.click(within(paletteSection).getByRole('button', { name: /HTTP Request/ }));
    expect(await screen.findByText(/2 nodes/)).toBeInTheDocument();
  });

  it('browses the node catalog, filters by search, and inserts a node into the active workflow', async () => {
    installFetchRouter();
    render(
      <I18nProvider>
        <App />
      </I18nProvider>,
    );

    expect(await screen.findByRole('heading', { name: 'Workspace overview' })).toBeInTheDocument();
    const nav = screen.getByRole('navigation', { name: 'Primary navigation' });
    fireEvent.click(within(nav).getByRole('button', { name: /Node Library/ }));
    expect(await screen.findByRole('heading', { name: 'Node Library' })).toBeInTheDocument();

    const search = await screen.findByLabelText(
      'Search nodes, IDs, categories, or descriptions...',
    );
    fireEvent.keyDown(window, { key: '/' });
    expect(search).toHaveFocus();
    expect(
      (await screen.findAllByRole('button', { name: /Manual Trigger/ })).length,
    ).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: /HTTP Request/ })).toBeInTheDocument();

    fireEvent.change(search, { target: { value: 'http' } });
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: /Manual Trigger/ })).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: /HTTP Request/ })).toBeInTheDocument();
    });
    expect(screen.getAllByText('breefer.httpRequest').length).toBeGreaterThan(0);
    expect(screen.getAllByText('HTTP/API').length).toBeGreaterThanOrEqual(2);

    fireEvent.click(screen.getByRole('button', { name: 'Insert into workflow' }));
    expect(await screen.findByText(/2 nodes/)).toBeInTheDocument();
    expect((await screen.findAllByText('HTTP Request')).length).toBeGreaterThanOrEqual(2);
  });

  it('inspects run history node data and replays from a selected node', async () => {
    installFetchRouter();
    const onReplay = vi.fn();
    render(
      <I18nProvider>
        <RunsView onReplay={onReplay} />
      </I18nProvider>,
    );

    const row = await screen.findByRole('cell', { name: 'Daily Digest' });
    fireEvent.click(row);
    expect(await screen.findByLabelText('Run inspector')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Inspect data' }));
    expect(screen.getByText((content) => content.includes('"ok": true'))).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Replay from node' }));
    expect(onReplay).toHaveBeenCalledWith('wf-1', 'run-1', 'node-1');
  });

  it('navigates from the command palette with the keyboard', async () => {
    installFetchRouter();
    render(
      <I18nProvider>
        <App />
      </I18nProvider>,
    );

    expect(await screen.findByRole('heading', { name: 'Workspace overview' })).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    const dialog = await screen.findByRole('dialog', { name: 'Command Palette' });
    const input = within(dialog).getByRole('combobox');
    expect(input).toHaveFocus();

    fireEvent.change(input, { target: { value: 'providers' } });
    const option = await within(dialog).findByRole('option', { name: /Providers/ });
    expect(option).toBeInTheDocument();
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(await screen.findByRole('heading', { name: 'Providers & models' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'Command Palette' })).not.toBeInTheDocument();
  });
});
