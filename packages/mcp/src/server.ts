import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

export const MCP_PROTOCOL_VERSION = '2024-11-05';

export interface JsonRpcRequest {
  jsonrpc: '2.0';
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

export interface JsonRpcResponse {
  jsonrpc: '2.0';
  id: string | number | null;
  result?: unknown;
  error?: {
    code: number;
    message: string;
    data?: unknown;
  };
}

export interface McpToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

const CUSTOM_NODE_PROPERTIES: Record<string, unknown> = {
  id: {
    type: 'string',
    description:
      'Unique custom node ID (must not start with "breefer.", e.g. "custom.sentimentScore").',
  },
  name: { type: 'string', description: 'Display name shown on the canvas.' },
  description: { type: 'string', description: 'What the custom node does.' },
  category: {
    type: 'string',
    enum: [
      'Triggers',
      'HTTP/API',
      'Data Transform',
      'Logic/Flow',
      'Files',
      'Database',
      'Messaging',
      'LLM',
      'Utility',
      'Custom',
    ],
    description: 'Palette category.',
  },
  icon: { type: 'string', description: 'Short icon name (default "puzzle").' },
  inputs: {
    type: 'array',
    description: 'Input ports, e.g. [{ "name": "main", "type": "json" }].',
    items: { type: 'object' },
  },
  outputs: {
    type: 'array',
    description: 'Output ports. Return { port, data } from code to route to a specific port.',
    items: { type: 'object' },
  },
  parameters: {
    type: 'array',
    description: 'Declarative parameter form schema (same shape as built-in nodes).',
    items: { type: 'object' },
  },
  credentialTypes: {
    type: 'array',
    items: { type: 'string' },
    description: 'Optional credential types available to the node as `credentials`.',
  },
  code: {
    type: 'string',
    description:
      'Async JavaScript body. Receives input, parameters, credentials, helpers (interpolate, fetch, sleep), console. Must return a JSON-serializable object or { port, data }.',
  },
  timeoutMs: { type: 'number', description: 'Execution timeout in milliseconds (50-30000).' },
};

export const MCP_TOOLS: readonly McpToolDefinition[] = [
  {
    name: 'breefer_setup_status',
    description:
      'Checks local Breefer Beacon setup state (.env, data directory) and whether the HTTP API is reachable.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'breefer_health',
    description: 'Calls GET /api/health on the Breefer Beacon server.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'breefer_list_nodes',
    description:
      'Lists all registered workflow nodes (built-in and custom), ports, and declarative parameter schemas.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'breefer_list_providers',
    description: 'Lists all LLM providers, supported models, pricing, and policy status.',
    inputSchema: {
      type: 'object',
      properties: {
        workflowId: { type: 'string', description: 'Optional workflow ID for policy evaluation.' },
      },
    },
  },
  {
    name: 'breefer_list_credential_types',
    description: 'Lists credential types and their required fields.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'breefer_list_workflows',
    description: 'Lists saved workflows (paginated).',
    inputSchema: {
      type: 'object',
      properties: {
        limit: { type: 'number', default: 25 },
        offset: { type: 'number', default: 0 },
      },
    },
  },
  {
    name: 'breefer_get_workflow',
    description: 'Fetches a full workflow definition by ID.',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string' } },
      required: ['id'],
    },
  },
  {
    name: 'breefer_create_workflow',
    description: 'Creates a new workflow graph in Breefer Beacon.',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        description: { type: 'string' },
        nodes: { type: 'array', items: { type: 'object' } },
        edges: { type: 'array', items: { type: 'object' } },
      },
      required: ['name', 'nodes', 'edges'],
    },
  },
  {
    name: 'breefer_update_workflow',
    description: 'Updates an existing workflow by ID (creates a new version snapshot).',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string' },
        name: { type: 'string' },
        description: { type: 'string' },
        nodes: { type: 'array', items: { type: 'object' } },
        edges: { type: 'array', items: { type: 'object' } },
        versionComment: { type: 'string' },
      },
      required: ['id', 'name', 'nodes', 'edges'],
    },
  },
  {
    name: 'breefer_delete_workflow',
    description: 'Deletes a workflow by ID.',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string' } },
      required: ['id'],
    },
  },
  {
    name: 'breefer_list_workflow_versions',
    description: 'Lists version snapshots for a workflow.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string' },
        limit: { type: 'number', default: 25 },
        offset: { type: 'number', default: 0 },
      },
      required: ['id'],
    },
  },
  {
    name: 'breefer_rollback_workflow',
    description: 'Rolls a workflow back to a previous version snapshot.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string' },
        version: { type: 'number' },
      },
      required: ['id', 'version'],
    },
  },
  {
    name: 'breefer_export_workflow_yaml',
    description: 'Exports a workflow definition in Breefer Beacon YAML format.',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string' } },
      required: ['id'],
    },
  },
  {
    name: 'breefer_import_workflow_yaml',
    description:
      'Imports a workflow from YAML text (also auto-detects n8n workflow exports containing connections).',
    inputSchema: {
      type: 'object',
      properties: { yaml: { type: 'string' } },
      required: ['yaml'],
    },
  },
  {
    name: 'breefer_import_n8n_workflow',
    description:
      'Imports an n8n workflow export (JSON object or JSON string with nodes + connections), converting n8n nodes and connections into Breefer nodes with a warnings report.',
    inputSchema: {
      type: 'object',
      properties: {
        workflow: { type: 'object', description: 'Parsed n8n workflow JSON object.' },
        json: { type: 'string', description: 'Raw n8n workflow JSON string.' },
        name: { type: 'string', description: 'Optional workflow name override.' },
      },
    },
  },
  {
    name: 'breefer_list_templates',
    description: 'Lists built-in workflow templates from the Discover gallery.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'breefer_create_workflow_from_template',
    description: 'Creates a new saved workflow from a built-in workflow template.',
    inputSchema: {
      type: 'object',
      properties: {
        templateId: { type: 'string' },
        id: { type: 'string', description: 'Optional alias for templateId.' },
      },
      required: ['templateId'],
    },
  },
  {
    name: 'breefer_run_workflow',
    description: 'Executes or dry-runs a workflow by ID.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string' },
        mode: { type: 'string', enum: ['manual', 'dry_run'], default: 'manual' },
        triggerPayload: { type: 'object' },
        waitForCompletion: { type: 'boolean', default: true },
      },
      required: ['id'],
    },
  },
  {
    name: 'breefer_list_runs',
    description: 'Lists recent execution runs with optional status filter.',
    inputSchema: {
      type: 'object',
      properties: {
        limit: { type: 'number', default: 20 },
        status: { type: 'string' },
      },
    },
  },
  {
    name: 'breefer_get_run',
    description: 'Fetches a full run record including per-node inputs, outputs, and error hints.',
    inputSchema: {
      type: 'object',
      properties: { runId: { type: 'string' } },
      required: ['runId'],
    },
  },
  {
    name: 'breefer_cancel_run',
    description: 'Requests cancellation of an active workflow run.',
    inputSchema: {
      type: 'object',
      properties: { runId: { type: 'string' } },
      required: ['runId'],
    },
  },
  {
    name: 'breefer_get_costs',
    description: 'Returns aggregated token, cost, and latency analytics per workflow and model.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'breefer_list_credentials',
    description: 'Lists masked credential metadata (never returns raw secret values).',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'breefer_get_model_policy',
    description: 'Reads the workspace model allow/deny policy rules.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'breefer_update_model_policy',
    description: 'Replaces the workspace model allow/deny policy rules.',
    inputSchema: {
      type: 'object',
      properties: {
        policy: {
          type: 'object',
          description:
            'Policy object: { version, defaultAction: "allow"|"deny", rules: [{ id, effect, provider, model, reason, workflowId? }] }.',
        },
      },
      required: ['policy'],
    },
  },
  {
    name: 'breefer_list_audit_logs',
    description: 'Lists recent policy, credential, workflow, and custom node audit log entries.',
    inputSchema: {
      type: 'object',
      properties: {
        limit: { type: 'number', default: 50 },
        offset: { type: 'number', default: 0 },
      },
    },
  },
  {
    name: 'breefer_list_custom_nodes',
    description: 'Lists all saved custom JavaScript nodes.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'breefer_get_custom_node',
    description: 'Fetches one custom node definition by ID.',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string' } },
      required: ['id'],
    },
  },
  {
    name: 'breefer_create_custom_node',
    description:
      'Creates a custom JavaScript node that becomes immediately available in the node palette and workflow engine.',
    inputSchema: {
      type: 'object',
      properties: CUSTOM_NODE_PROPERTIES,
      required: ['id', 'name', 'code'],
    },
  },
  {
    name: 'breefer_update_custom_node',
    description: 'Updates an existing custom node. Omitted fields keep their existing values.',
    inputSchema: {
      type: 'object',
      properties: {
        ...CUSTOM_NODE_PROPERTIES,
        id: { type: 'string', description: 'ID of the existing custom node to update.' },
      },
      required: ['id'],
    },
  },
  {
    name: 'breefer_delete_custom_node',
    description: 'Deletes a custom node by ID.',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string' } },
      required: ['id'],
    },
  },
  {
    name: 'breefer_test_custom_node',
    description:
      'Runs a stored custom node (by ID) or a full custom node spec against sample input and returns its output or structured error.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Existing custom node ID to test.' },
        spec: { type: 'object', description: 'Full custom node spec to test without saving.' },
        input: { type: 'object', description: 'Sample input payload.' },
        parameters: { type: 'object', description: 'Sample parameter values.' },
      },
    },
  },
];

export const MCP_RESOURCES: readonly {
  uri: string;
  name: string;
  description: string;
  mimeType: string;
}[] = [
  {
    uri: 'breefer://nodes',
    name: 'Node catalog',
    description: 'All registered built-in and custom nodes with parameter schemas.',
    mimeType: 'application/json',
  },
  {
    uri: 'breefer://providers',
    name: 'LLM providers',
    description: 'LLM providers, models, pricing, and policy decisions.',
    mimeType: 'application/json',
  },
  {
    uri: 'breefer://workflows',
    name: 'Workflows',
    description: 'Saved workflow definitions.',
    mimeType: 'application/json',
  },
  {
    uri: 'breefer://runs',
    name: 'Execution runs',
    description: 'Recent execution history with per-node outputs.',
    mimeType: 'application/json',
  },
  {
    uri: 'breefer://model-policy',
    name: 'Model policy',
    description: 'Workspace model allow/deny rules.',
    mimeType: 'application/json',
  },
  {
    uri: 'breefer://credentials',
    name: 'Credentials metadata',
    description: 'Masked credential metadata (never raw secrets).',
    mimeType: 'application/json',
  },
  {
    uri: 'breefer://audit-logs',
    name: 'Audit logs',
    description: 'Recent policy and security audit entries.',
    mimeType: 'application/json',
  },
];

export const MCP_RESOURCE_TEMPLATES: readonly {
  uriTemplate: string;
  name: string;
  description: string;
  mimeType: string;
}[] = [
  {
    uriTemplate: 'breefer://workflows/{workflowId}',
    name: 'Workflow definition',
    description: 'Read a single workflow by ID.',
    mimeType: 'application/json',
  },
  {
    uriTemplate: 'breefer://runs/{runId}',
    name: 'Execution run',
    description: 'Read a single execution run by ID.',
    mimeType: 'application/json',
  },
  {
    uriTemplate: 'breefer://custom-nodes/{nodeId}',
    name: 'Custom node',
    description: 'Read a single custom node definition by ID.',
    mimeType: 'application/json',
  },
];

const STATIC_RESOURCE_PATHS: Record<string, string> = {
  'breefer://nodes': '/api/catalog/nodes',
  'breefer://providers': '/api/catalog/providers',
  'breefer://workflows': '/api/workflows?limit=100&offset=0',
  'breefer://runs': '/api/runs?limit=50&offset=0',
  'breefer://model-policy': '/api/policies/models',
  'breefer://credentials': '/api/credentials?limit=100&offset=0',
  'breefer://audit-logs': '/api/audit-logs?limit=100&offset=0',
};

function resolveResourcePath(uri: string): string | null {
  const staticPath = STATIC_RESOURCE_PATHS[uri];
  if (staticPath) return staticPath;

  const workflowMatch = /^breefer:\/\/workflows\/([^/]+)$/.exec(uri);
  if (workflowMatch?.[1]) {
    return `/api/workflows/${encodeURIComponent(decodeURIComponent(workflowMatch[1]))}`;
  }
  const runMatch = /^breefer:\/\/runs\/([^/]+)$/.exec(uri);
  if (runMatch?.[1]) {
    return `/api/runs/${encodeURIComponent(decodeURIComponent(runMatch[1]))}`;
  }
  const customNodeMatch = /^breefer:\/\/custom-nodes\/([^/]+)$/.exec(uri);
  if (customNodeMatch?.[1]) {
    return `/api/custom-nodes/${encodeURIComponent(decodeURIComponent(customNodeMatch[1]))}`;
  }
  return null;
}

export interface McpServerOptions {
  apiBaseUrl: string;
  fetchImpl?: typeof fetch;
  repoRoot?: string;
}

function asString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function asNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function toolResult(payload: unknown, isError = false) {
  const text = typeof payload === 'string' ? payload : JSON.stringify(payload, null, 2);
  const structuredContent: Record<string, unknown> =
    payload !== null && typeof payload === 'object' && !Array.isArray(payload)
      ? (payload as Record<string, unknown>)
      : { value: payload };
  return {
    content: [{ type: 'text', text }],
    structuredContent,
    ...(isError ? { isError: true } : {}),
  };
}

async function callApi(
  fetchFn: typeof fetch,
  baseUrl: string,
  path: string,
  init?: RequestInit,
  timeoutMs = 30_000,
): Promise<{ ok: boolean; status: number; data: unknown }> {
  const res = await fetchFn(`${baseUrl}${path}`, {
    ...init,
    headers: {
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      'X-Breefer-CSRF': '1',
      ...(init?.headers ?? {}),
    },
    signal: AbortSignal.timeout(timeoutMs),
  });
  const text = await res.text();
  let data: unknown = text;
  try {
    data = text ? (JSON.parse(text) as unknown) : {};
  } catch {
    data = text;
  }
  return { ok: res.ok, status: res.status, data };
}

function pickDefined(
  args: Record<string, unknown>,
  keys: readonly string[],
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of keys) {
    if (args[key] !== undefined) {
      out[key] = args[key];
    }
  }
  return out;
}

async function executeTool(
  name: string,
  args: Record<string, unknown>,
  options: McpServerOptions,
): Promise<ReturnType<typeof toolResult>> {
  const baseUrl = options.apiBaseUrl.replace(/\/+$/, '');
  const fetchFn = options.fetchImpl ?? fetch;
  const repoRoot = options.repoRoot ?? resolve(process.cwd());

  try {
    switch (name) {
      case 'breefer_setup_status': {
        const hasEnv = existsSync(resolve(repoRoot, '.env'));
        const hasDataDir = existsSync(resolve(repoRoot, 'data'));
        let serverReachable = false;
        let serverHealth: unknown = null;
        try {
          const r = await callApi(fetchFn, baseUrl, '/api/health');
          serverReachable = r.ok;
          serverHealth = r.data;
        } catch {
          serverReachable = false;
        }
        return toolResult({
          apiBaseUrl: baseUrl,
          hasEnvFile: hasEnv,
          hasDataDir,
          serverReachable,
          serverHealth,
          hint: serverReachable
            ? 'Server is running and ready.'
            : 'Run "pnpm setup" (first time) and "pnpm dev" or "pnpm start" to launch Breefer Beacon.',
        });
      }

      case 'breefer_health': {
        const r = await callApi(fetchFn, baseUrl, '/api/health');
        return toolResult(r.data, !r.ok);
      }

      case 'breefer_list_nodes': {
        const r = await callApi(fetchFn, baseUrl, '/api/catalog/nodes');
        return toolResult(r.data, !r.ok);
      }

      case 'breefer_list_providers': {
        const wfId = asString(args['workflowId']);
        const query = wfId ? `?workflowId=${encodeURIComponent(wfId)}` : '';
        const r = await callApi(fetchFn, baseUrl, `/api/catalog/providers${query}`);
        return toolResult(r.data, !r.ok);
      }

      case 'breefer_list_credential_types': {
        const r = await callApi(fetchFn, baseUrl, '/api/catalog/credentials');
        return toolResult(r.data, !r.ok);
      }

      case 'breefer_list_workflows': {
        const limit = asNumber(args['limit'], 25);
        const offset = asNumber(args['offset'], 0);
        const r = await callApi(fetchFn, baseUrl, `/api/workflows?limit=${limit}&offset=${offset}`);
        return toolResult(r.data, !r.ok);
      }

      case 'breefer_get_workflow': {
        const id = encodeURIComponent(asString(args['id']));
        const r = await callApi(fetchFn, baseUrl, `/api/workflows/${id}`);
        return toolResult(r.data, !r.ok);
      }

      case 'breefer_create_workflow': {
        const r = await callApi(fetchFn, baseUrl, '/api/workflows', {
          method: 'POST',
          body: JSON.stringify({
            name: args['name'],
            description: args['description'] ?? '',
            nodes: args['nodes'] ?? [],
            edges: args['edges'] ?? [],
            settings: {},
          }),
        });
        return toolResult(r.data, !r.ok);
      }

      case 'breefer_update_workflow': {
        const id = encodeURIComponent(asString(args['id']));
        const r = await callApi(fetchFn, baseUrl, `/api/workflows/${id}`, {
          method: 'PUT',
          body: JSON.stringify({
            name: args['name'],
            description: args['description'] ?? '',
            nodes: args['nodes'] ?? [],
            edges: args['edges'] ?? [],
            settings: {},
            versionComment: args['versionComment'] ?? 'Updated via MCP',
          }),
        });
        return toolResult(r.data, !r.ok);
      }

      case 'breefer_delete_workflow': {
        const id = encodeURIComponent(asString(args['id']));
        const r = await callApi(fetchFn, baseUrl, `/api/workflows/${id}`, { method: 'DELETE' });
        return toolResult(r.data, !r.ok);
      }

      case 'breefer_list_workflow_versions': {
        const id = encodeURIComponent(asString(args['id']));
        const limit = asNumber(args['limit'], 25);
        const offset = asNumber(args['offset'], 0);
        const r = await callApi(
          fetchFn,
          baseUrl,
          `/api/workflows/${id}/versions?limit=${limit}&offset=${offset}`,
        );
        return toolResult(r.data, !r.ok);
      }

      case 'breefer_rollback_workflow': {
        const id = encodeURIComponent(asString(args['id']));
        const r = await callApi(fetchFn, baseUrl, `/api/workflows/${id}/rollback`, {
          method: 'POST',
          body: JSON.stringify({ version: asNumber(args['version'], 1) }),
        });
        return toolResult(r.data, !r.ok);
      }

      case 'breefer_export_workflow_yaml': {
        const id = encodeURIComponent(asString(args['id']));
        const r = await callApi(fetchFn, baseUrl, `/api/workflows/${id}/export`);
        return toolResult(r.data, !r.ok);
      }

      case 'breefer_import_workflow_yaml': {
        const r = await callApi(fetchFn, baseUrl, '/api/workflows/import', {
          method: 'POST',
          body: JSON.stringify({ yaml: args['yaml'] }),
        });
        return toolResult(r.data, !r.ok);
      }

      case 'breefer_import_n8n_workflow': {
        const body = pickDefined(args, ['workflow', 'json', 'name']);
        const r = await callApi(
          fetchFn,
          baseUrl,
          '/api/workflows/import-n8n',
          { method: 'POST', body: JSON.stringify(body) },
          60_000,
        );
        return toolResult(r.data, !r.ok);
      }

      case 'breefer_list_templates': {
        const r = await callApi(fetchFn, baseUrl, '/api/templates');
        return toolResult(r.data, !r.ok);
      }

      case 'breefer_create_workflow_from_template': {
        const templateId = encodeURIComponent(asString(args['templateId']) || asString(args['id']));
        const r = await callApi(fetchFn, baseUrl, `/api/templates/${templateId}/create`, {
          method: 'POST',
          body: '{}',
        });
        return toolResult(r.data, !r.ok);
      }

      case 'breefer_run_workflow': {
        const id = encodeURIComponent(asString(args['id']));
        const r = await callApi(
          fetchFn,
          baseUrl,
          `/api/workflows/${id}/run`,
          {
            method: 'POST',
            body: JSON.stringify({
              mode: args['mode'] ?? 'manual',
              triggerPayload: args['triggerPayload'] ?? {},
              waitForCompletion: args['waitForCompletion'] ?? true,
            }),
          },
          120_000,
        );
        return toolResult(r.data, !r.ok);
      }

      case 'breefer_list_runs': {
        const limit = asNumber(args['limit'], 20);
        const status = asString(args['status']);
        const query = `limit=${limit}${status ? `&status=${encodeURIComponent(status)}` : ''}`;
        const r = await callApi(fetchFn, baseUrl, `/api/runs?${query}`);
        return toolResult(r.data, !r.ok);
      }

      case 'breefer_get_run': {
        const runId = encodeURIComponent(asString(args['runId']));
        const r = await callApi(fetchFn, baseUrl, `/api/runs/${runId}`);
        return toolResult(r.data, !r.ok);
      }

      case 'breefer_cancel_run': {
        const runId = encodeURIComponent(asString(args['runId']));
        const r = await callApi(fetchFn, baseUrl, `/api/runs/${runId}/cancel`, { method: 'POST' });
        return toolResult(r.data, !r.ok);
      }

      case 'breefer_get_costs': {
        const r = await callApi(fetchFn, baseUrl, '/api/analytics/costs');
        return toolResult(r.data, !r.ok);
      }

      case 'breefer_list_credentials': {
        const r = await callApi(fetchFn, baseUrl, '/api/credentials?limit=50&offset=0');
        return toolResult(r.data, !r.ok);
      }

      case 'breefer_get_model_policy': {
        const r = await callApi(fetchFn, baseUrl, '/api/policies/models');
        return toolResult(r.data, !r.ok);
      }

      case 'breefer_update_model_policy': {
        const policy = args['policy'];
        const r = await callApi(fetchFn, baseUrl, '/api/policies/models', {
          method: 'PUT',
          body: JSON.stringify(policy),
        });
        return toolResult(r.data, !r.ok);
      }

      case 'breefer_list_audit_logs': {
        const limit = asNumber(args['limit'], 50);
        const offset = asNumber(args['offset'], 0);
        const r = await callApi(
          fetchFn,
          baseUrl,
          `/api/audit-logs?limit=${limit}&offset=${offset}`,
        );
        return toolResult(r.data, !r.ok);
      }

      case 'breefer_list_custom_nodes': {
        const r = await callApi(fetchFn, baseUrl, '/api/custom-nodes');
        return toolResult(r.data, !r.ok);
      }

      case 'breefer_get_custom_node': {
        const id = encodeURIComponent(asString(args['id']));
        const r = await callApi(fetchFn, baseUrl, `/api/custom-nodes/${id}`);
        return toolResult(r.data, !r.ok);
      }

      case 'breefer_create_custom_node': {
        const body = pickDefined(args, [
          'id',
          'name',
          'description',
          'category',
          'icon',
          'inputs',
          'outputs',
          'parameters',
          'credentialTypes',
          'code',
          'timeoutMs',
        ]);
        const r = await callApi(fetchFn, baseUrl, '/api/custom-nodes', {
          method: 'POST',
          body: JSON.stringify(body),
        });
        return toolResult(r.data, !r.ok);
      }

      case 'breefer_update_custom_node': {
        const rawId = asString(args['id']);
        const id = encodeURIComponent(rawId);
        const existingRes = await callApi(fetchFn, baseUrl, `/api/custom-nodes/${id}`);
        if (!existingRes.ok) {
          return toolResult(existingRes.data, true);
        }
        const existing =
          existingRes.data && typeof existingRes.data === 'object'
            ? (existingRes.data as Record<string, unknown>)
            : {};
        const patch = pickDefined(args, [
          'name',
          'description',
          'category',
          'icon',
          'inputs',
          'outputs',
          'parameters',
          'credentialTypes',
          'code',
          'timeoutMs',
        ]);
        const r = await callApi(fetchFn, baseUrl, `/api/custom-nodes/${id}`, {
          method: 'PUT',
          body: JSON.stringify({ ...existing, ...patch, id: rawId }),
        });
        return toolResult(r.data, !r.ok);
      }

      case 'breefer_delete_custom_node': {
        const id = encodeURIComponent(asString(args['id']));
        const r = await callApi(fetchFn, baseUrl, `/api/custom-nodes/${id}`, { method: 'DELETE' });
        return toolResult(r.data, !r.ok);
      }

      case 'breefer_test_custom_node': {
        const body = pickDefined(args, ['id', 'spec', 'input', 'parameters']);
        const r = await callApi(fetchFn, baseUrl, '/api/custom-nodes/test', {
          method: 'POST',
          body: JSON.stringify(body),
        });
        return toolResult(r.data, !r.ok);
      }

      default:
        return toolResult({ error: `Unknown MCP tool "${name}".` }, true);
    }
  } catch (err) {
    return toolResult(
      {
        error: err instanceof Error ? err.message : 'Unexpected MCP tool error',
        hint: `Ensure Breefer Beacon server is running at ${baseUrl}.`,
      },
      true,
    );
  }
}

export async function handleJsonRpcMessage(
  msg: JsonRpcRequest,
  options: McpServerOptions,
): Promise<JsonRpcResponse | null> {
  // Notifications do not receive a response
  if (msg.id === undefined || msg.id === null) {
    return null;
  }

  switch (msg.method) {
    case 'initialize':
      return {
        jsonrpc: '2.0',
        id: msg.id,
        result: {
          protocolVersion: MCP_PROTOCOL_VERSION,
          capabilities: { tools: {}, resources: {} },
          serverInfo: {
            name: 'breefer-beacon-mcp',
            version: '0.2.0',
          },
          instructions:
            'Control Breefer Beacon workflows, custom nodes, n8n imports, runs, credentials metadata, and model policy. Every tool returns structuredContent alongside a JSON text block.',
        },
      };

    case 'ping':
      return { jsonrpc: '2.0', id: msg.id, result: {} };

    case 'tools/list':
      return {
        jsonrpc: '2.0',
        id: msg.id,
        result: { tools: MCP_TOOLS },
      };

    case 'tools/call': {
      const params = msg.params ?? {};
      const toolName = asString(params['name']);
      const rawArgs = params['arguments'];
      const args =
        rawArgs && typeof rawArgs === 'object' && !Array.isArray(rawArgs)
          ? (rawArgs as Record<string, unknown>)
          : {};
      const result = await executeTool(toolName, args, options);
      return { jsonrpc: '2.0', id: msg.id, result };
    }

    case 'resources/list':
      return {
        jsonrpc: '2.0',
        id: msg.id,
        result: { resources: MCP_RESOURCES },
      };

    case 'resources/templates/list':
      return {
        jsonrpc: '2.0',
        id: msg.id,
        result: { resourceTemplates: MCP_RESOURCE_TEMPLATES },
      };

    case 'resources/read': {
      const uri = asString((msg.params ?? {})['uri']);
      const path = resolveResourcePath(uri);
      if (!path) {
        return {
          jsonrpc: '2.0',
          id: msg.id,
          error: { code: -32602, message: `Unknown resource URI: ${uri}` },
        };
      }
      const baseUrl = options.apiBaseUrl.replace(/\/+$/, '');
      const fetchFn = options.fetchImpl ?? fetch;
      try {
        const r = await callApi(fetchFn, baseUrl, path);
        if (!r.ok) {
          return {
            jsonrpc: '2.0',
            id: msg.id,
            result: {
              contents: [
                {
                  uri,
                  mimeType: 'application/json',
                  text: JSON.stringify({ error: r.data, status: r.status }),
                },
              ],
            },
          };
        }
        const text = typeof r.data === 'string' ? r.data : JSON.stringify(r.data);
        return {
          jsonrpc: '2.0',
          id: msg.id,
          result: {
            contents: [{ uri, mimeType: 'application/json', text }],
          },
        };
      } catch (err) {
        return {
          jsonrpc: '2.0',
          id: msg.id,
          error: {
            code: -32000,
            message: err instanceof Error ? err.message : 'Failed to read resource',
          },
        };
      }
    }

    default:
      return {
        jsonrpc: '2.0',
        id: msg.id,
        error: {
          code: -32601,
          message: `Method not found: ${msg.method}`,
        },
      };
  }
}
