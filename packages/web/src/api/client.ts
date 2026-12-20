import type {
  AdminSystemInfo,
  AnalyticsCostsResponse,
  AuditLogEntry,
  BackupSnapshot,
  CredentialRecord,
  CredentialTypeItem,
  CustomNodeRecord,
  CustomNodeSpecInput,
  CustomNodeTestResponse,
  ExecutionRun,
  McpServerInfo,
  ModelPolicyConfig,
  N8nImportResponse,
  NodeCatalogItem,
  PaginatedResult,
  PolicySimulationResult,
  ProviderCatalogItem,
  RestoreResponse,
  WorkflowDefinition,
  WorkflowTemplateItem,
  WorkflowVersion,
} from './types';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly fixHint: string,
  ) {
    super(message);
  }
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      'X-Breefer-CSRF': '1',
      ...(init?.headers ?? {}),
    },
  });

  if (!res.ok) {
    let body: { code?: string; message?: string; fixHint?: string } = {};
    try {
      body = (await res.json()) as { code?: string; message?: string; fixHint?: string };
    } catch {
      // ignore non-json error body
    }
    throw new ApiError(
      res.status,
      body.code ?? `HTTP_${res.status}`,
      body.message ?? `Request failed with HTTP ${res.status}`,
      body.fixHint ?? 'Check server logs for details.',
    );
  }

  return (await res.json()) as T;
}

export const api = {
  getHealth: () => requestJson<{ status: string; version: string }>('/api/health'),
  getNodes: () => requestJson<{ items: NodeCatalogItem[] }>('/api/catalog/nodes'),
  listTemplates: () => requestJson<{ items: WorkflowTemplateItem[] }>('/api/templates'),
  createWorkflowFromTemplate: (templateId: string) =>
    requestJson<WorkflowDefinition>(`/api/templates/${encodeURIComponent(templateId)}/create`, {
      method: 'POST',
      body: '{}',
    }),
  getProviders: (workflowId?: string) =>
    requestJson<{ items: ProviderCatalogItem[] }>(
      `/api/catalog/providers${workflowId ? `?workflowId=${encodeURIComponent(workflowId)}` : ''}`,
    ),
  getCredentialTypes: () =>
    requestJson<{ items: CredentialTypeItem[] }>('/api/catalog/credentials'),

  listWorkflows: (limit = 50, offset = 0) =>
    requestJson<PaginatedResult<WorkflowDefinition>>(
      `/api/workflows?limit=${limit}&offset=${offset}`,
    ),
  createWorkflow: (payload: Partial<WorkflowDefinition> & { name: string }) =>
    requestJson<WorkflowDefinition>('/api/workflows', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  saveWorkflow: (id: string, payload: WorkflowDefinition, versionComment?: string) =>
    requestJson<WorkflowDefinition>(`/api/workflows/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify({ ...payload, versionComment }),
    }),
  deleteWorkflow: (id: string) =>
    requestJson<{ deleted: boolean }>(`/api/workflows/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  listVersions: (id: string) =>
    requestJson<PaginatedResult<WorkflowVersion>>(
      `/api/workflows/${encodeURIComponent(id)}/versions?limit=25&offset=0`,
    ),
  rollbackWorkflow: (id: string, version: number) =>
    requestJson<WorkflowDefinition>(`/api/workflows/${encodeURIComponent(id)}/rollback`, {
      method: 'POST',
      body: JSON.stringify({ version }),
    }),
  exportWorkflowYaml: async (id: string) => {
    const res = await fetch(`/api/workflows/${encodeURIComponent(id)}/export`);
    if (!res.ok) throw new Error(`Export failed (${res.status})`);
    return res.text();
  },
  importWorkflowYaml: (yaml: string) =>
    requestJson<WorkflowDefinition>('/api/workflows/import', {
      method: 'POST',
      body: JSON.stringify({ yaml }),
    }),
  importN8nWorkflow: (payload: { workflow?: unknown; json?: string; name?: string }) =>
    requestJson<N8nImportResponse>('/api/workflows/import-n8n', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listCustomNodes: () => requestJson<{ items: CustomNodeRecord[] }>('/api/custom-nodes'),
  createCustomNode: (payload: CustomNodeSpecInput) =>
    requestJson<CustomNodeRecord>('/api/custom-nodes', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateCustomNode: (id: string, payload: CustomNodeSpecInput) =>
    requestJson<CustomNodeRecord>(`/api/custom-nodes/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  deleteCustomNode: (id: string) =>
    requestJson<{ deleted: boolean }>(`/api/custom-nodes/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  testCustomNode: (payload: {
    id?: string;
    spec?: CustomNodeSpecInput;
    input?: Record<string, unknown>;
    parameters?: Record<string, unknown>;
  }) =>
    requestJson<CustomNodeTestResponse>('/api/custom-nodes/test', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  runWorkflow: (
    id: string,
    payload: {
      mode: 'manual' | 'dry_run' | 'replay';
      triggerPayload?: Record<string, unknown>;
      replayFromRunId?: string;
      replayFromNodeId?: string;
    },
  ) =>
    requestJson<{ runId: string; correlationId: string; status: string }>(
      `/api/workflows/${encodeURIComponent(id)}/run`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    ),

  listRuns: (
    params: { limit?: number; offset?: number; status?: string; workflowId?: string } = {},
  ) => {
    const q = new URLSearchParams({
      limit: String(params.limit ?? 20),
      offset: String(params.offset ?? 0),
    });
    if (params.status) q.set('status', params.status);
    if (params.workflowId) q.set('workflowId', params.workflowId);
    return requestJson<PaginatedResult<ExecutionRun>>(`/api/runs?${q.toString()}`);
  },
  getRun: (runId: string) => requestJson<ExecutionRun>(`/api/runs/${encodeURIComponent(runId)}`),
  cancelRun: (runId: string) =>
    requestJson<{ cancelled: boolean; reason?: string }>(
      `/api/runs/${encodeURIComponent(runId)}/cancel`,
      { method: 'POST', body: '{}' },
    ),

  getAnalyticsCosts: () => requestJson<AnalyticsCostsResponse>('/api/analytics/costs'),

  listCredentials: (limit = 50, offset = 0) =>
    requestJson<PaginatedResult<CredentialRecord>>(
      `/api/credentials?limit=${limit}&offset=${offset}`,
    ),
  createCredential: (payload: { name: string; type: string; data: Record<string, string> }) =>
    requestJson<CredentialRecord>('/api/credentials', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  testCredential: (id: string) =>
    requestJson<{ ok: boolean; message: string }>(
      `/api/credentials/${encodeURIComponent(id)}/test`,
      { method: 'POST', body: '{}' },
    ),
  deleteCredential: (id: string) =>
    requestJson<{ deleted: boolean }>(`/api/credentials/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  getModelPolicy: () => requestJson<ModelPolicyConfig>('/api/policies/models'),
  saveModelPolicy: (policy: ModelPolicyConfig) =>
    requestJson<ModelPolicyConfig>('/api/policies/models', {
      method: 'PUT',
      body: JSON.stringify(policy),
    }),
  listAuditLogs: (limit = 50, offset = 0) =>
    requestJson<PaginatedResult<AuditLogEntry>>(`/api/audit-logs?limit=${limit}&offset=${offset}`),
  simulateModelPolicy: (payload: {
    provider: string;
    model: string;
    workflowId?: string;
    policy?: ModelPolicyConfig;
  }) =>
    requestJson<PolicySimulationResult>('/api/policies/models/simulate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getAdminSystem: () => requestJson<AdminSystemInfo>('/api/admin/system'),
  getAdminMcp: () => requestJson<McpServerInfo>('/api/admin/mcp'),
  downloadAdminBackup: async () => {
    const res = await fetch('/api/admin/backup');
    if (!res.ok) throw new Error(`Backup export failed (${res.status})`);
    return (await res.json()) as BackupSnapshot;
  },
  restoreAdminBackup: (backup: unknown) =>
    requestJson<RestoreResponse>('/api/admin/restore', {
      method: 'POST',
      body: JSON.stringify({ backup }),
    }),
};
