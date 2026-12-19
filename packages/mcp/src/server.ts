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
    description: 'Lists all registered workflow nodes, ports, and declarative parameter schemas.',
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
    description: 'Imports a workflow from YAML text.',
    inputSchema: {
      type: 'object',
      properties: { yaml: { type: 'string' } },
      required: ['yaml'],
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
];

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

function toolResultText(payload: unknown, isError = false) {
  return {
    content: [
      {
        type: 'text',
        text: typeof payload === 'string' ? payload : JSON.stringify(payload, null, 2),
      },
    ],
    ...(isError ? { isError: true } : {}),
  };
}

async function callApi(
  fetchFn: typeof fetch,
  baseUrl: string,
  path: string,
  init?: RequestInit,
): Promise<{ ok: boolean; status: number; data: unknown }> {
  const res = await fetchFn(`${baseUrl}${path}`, {
    ...init,
    headers: {
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      'X-Breefer-CSRF': '1',
      ...(init?.headers ?? {}),
    },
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

async function executeTool(
  name: string,
  args: Record<string, unknown>,
  options: McpServerOptions,
): Promise<ReturnType<typeof toolResultText>> {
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
        return toolResultText({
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
        return toolResultText(r.data, !r.ok);
      }

      case 'breefer_list_nodes': {
        const r = await callApi(fetchFn, baseUrl, '/api/catalog/nodes');
        return toolResultText(r.data, !r.ok);
      }

      case 'breefer_list_providers': {
        const wfId = asString(args['workflowId']);
        const query = wfId ? `?workflowId=${encodeURIComponent(wfId)}` : '';
        const r = await callApi(fetchFn, baseUrl, `/api/catalog/providers${query}`);
        return toolResultText(r.data, !r.ok);
      }

      case 'breefer_list_workflows': {
        const limit = asNumber(args['limit'], 25);
        const offset = asNumber(args['offset'], 0);
        const r = await callApi(fetchFn, baseUrl, `/api/workflows?limit=${limit}&offset=${offset}`);
        return toolResultText(r.data, !r.ok);
      }

      case 'breefer_get_workflow': {
        const id = encodeURIComponent(asString(args['id']));
        const r = await callApi(fetchFn, baseUrl, `/api/workflows/${id}`);
        return toolResultText(r.data, !r.ok);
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
        return toolResultText(r.data, !r.ok);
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
        return toolResultText(r.data, !r.ok);
      }

      case 'breefer_export_workflow_yaml': {
        const id = encodeURIComponent(asString(args['id']));
        const r = await callApi(fetchFn, baseUrl, `/api/workflows/${id}/export`);
        return toolResultText(r.data, !r.ok);
      }

      case 'breefer_import_workflow_yaml': {
        const r = await callApi(fetchFn, baseUrl, '/api/workflows/import', {
          method: 'POST',
          body: JSON.stringify({ yaml: args['yaml'] }),
        });
        return toolResultText(r.data, !r.ok);
      }

      case 'breefer_run_workflow': {
        const id = encodeURIComponent(asString(args['id']));
        const r = await callApi(fetchFn, baseUrl, `/api/workflows/${id}/run`, {
          method: 'POST',
          body: JSON.stringify({
            mode: args['mode'] ?? 'manual',
            triggerPayload: args['triggerPayload'] ?? {},
            waitForCompletion: args['waitForCompletion'] ?? true,
          }),
        });
        return toolResultText(r.data, !r.ok);
      }

      case 'breefer_list_runs': {
        const limit = asNumber(args['limit'], 20);
        const status = asString(args['status']);
        const query = `limit=${limit}${status ? `&status=${encodeURIComponent(status)}` : ''}`;
        const r = await callApi(fetchFn, baseUrl, `/api/runs?${query}`);
        return toolResultText(r.data, !r.ok);
      }

      case 'breefer_get_run': {
        const runId = encodeURIComponent(asString(args['runId']));
        const r = await callApi(fetchFn, baseUrl, `/api/runs/${runId}`);
        return toolResultText(r.data, !r.ok);
      }

      case 'breefer_get_costs': {
        const r = await callApi(fetchFn, baseUrl, '/api/analytics/costs');
        return toolResultText(r.data, !r.ok);
      }

      case 'breefer_list_credentials': {
        const r = await callApi(fetchFn, baseUrl, '/api/credentials?limit=50&offset=0');
        return toolResultText(r.data, !r.ok);
      }

      case 'breefer_get_model_policy': {
        const r = await callApi(fetchFn, baseUrl, '/api/policies/models');
        return toolResultText(r.data, !r.ok);
      }

      default:
        return toolResultText({ error: `Unknown MCP tool "${name}".` }, true);
    }
  } catch (err) {
    return toolResultText(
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
          capabilities: { tools: {} },
          serverInfo: {
            name: 'breefer-beacon-mcp',
            version: '0.1.0',
          },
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
