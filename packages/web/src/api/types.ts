export interface ParameterOption {
  label: string;
  value: string;
}

export interface ParameterDefinition {
  name: string;
  label: string;
  type: 'string' | 'textarea' | 'number' | 'boolean' | 'select' | 'json' | 'model';
  required?: boolean;
  defaultValue?: unknown;
  options?: ParameterOption[];
  validation?: {
    min?: number;
    max?: number;
    minLength?: number;
    maxLength?: number;
    pattern?: string;
  };
  ui?: {
    placeholder?: string;
    helpText?: string;
    rows?: number;
    supportsTemplates?: boolean;
    providerField?: string;
  };
}

export interface NodePort {
  name: string;
  type: string;
  description?: string;
}

export interface NodeCatalogItem {
  id: string;
  name: string;
  version: string;
  category: string;
  icon: string;
  description: string;
  inputs: NodePort[];
  outputs: NodePort[];
  parameters: ParameterDefinition[];
  credentials: Array<{ type: string; required: boolean; description?: string }>;
  custom?: boolean;
}

export interface ProviderModelItem {
  id: string;
  displayName: string;
  contextWindow: number;
  maxOutputTokens: number;
  policy: {
    allowed: boolean;
    ruleId: string;
    reason: string;
  };
}

export interface ProviderCatalogItem {
  id: string;
  name: string;
  credentialType: string;
  models: ProviderModelItem[];
}

export interface CredentialTypeItem {
  type: string;
  displayName: string;
  description: string;
  fields: Array<{
    name: string;
    label: string;
    type: 'secret' | 'string' | 'url';
    required: boolean;
    placeholder?: string;
    helpText?: string;
  }>;
}

export interface WorkflowNode {
  id: string;
  type: string;
  name: string;
  position: { x: number; y: number };
  parameters: Record<string, unknown>;
  credentialId?: string;
  retryPolicy?: {
    maxAttempts: number;
    initialDelayMs: number;
    backoffFactor: number;
    maxDelayMs: number;
  };
  continueOnError?: boolean;
  timeoutMs?: number;
}

export interface WorkflowEdge {
  id: string;
  sourceNodeId: string;
  sourcePort: string;
  targetNodeId: string;
  targetPort: string;
}

export interface WorkflowDefinition {
  id: string;
  name: string;
  description: string;
  version: number;
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
  settings: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface WorkflowVersion {
  id: string;
  workflowId: string;
  version: number;
  definition: WorkflowDefinition;
  comment: string;
  createdAt: string;
}

export interface NodeExecutionRecord {
  id: string;
  nodeId: string;
  nodeType: string;
  nodeName: string;
  status: string;
  attempt: number;
  startedAt: string;
  finishedAt?: string;
  durationMs?: number;
  input?: unknown;
  output?: unknown;
  error?: { code: string; category: string; message: string; fixHint: string };
  tokenUsage?: { inputTokens: number; outputTokens: number; totalTokens: number };
  costUsd?: number;
}

export interface ExecutionRun {
  id: string;
  workflowId: string;
  workflowName: string;
  workflowVersion: number;
  correlationId: string;
  status: string;
  mode: string;
  startedAt: string;
  finishedAt?: string;
  durationMs?: number;
  totalTokens: number;
  totalCostUsd: number;
  error?: { code: string; category: string; message: string; fixHint: string };
  nodeExecutions: NodeExecutionRecord[];
}

export interface CredentialRecord {
  id: string;
  name: string;
  type: string;
  maskedPreview: Record<string, string>;
  createdAt: string;
  updatedAt: string;
}

export interface ModelPolicyRule {
  id: string;
  effect: 'allow' | 'deny';
  provider: string;
  model: string;
  workflowId?: string;
  reason: string;
}

export interface ModelPolicyConfig {
  version: number;
  defaultAction: 'allow' | 'deny';
  rules: ModelPolicyRule[];
}

export interface AuditLogEntry {
  id: string;
  eventType: string;
  actor: string;
  workflowId?: string;
  resourceId?: string;
  details: Record<string, unknown>;
  timestamp: string;
}

export interface AnalyticsCostsResponse {
  totalRunsSampled: number;
  totalTokens: number;
  totalCostUsd: number;
  byWorkflow: Array<{
    workflowId: string;
    workflowName: string;
    runs: number;
    tokens: number;
    costUsd: number;
    avgDurationMs: number;
  }>;
  byModel: Array<{
    provider: string;
    model: string;
    calls: number;
    tokens: number;
    costUsd: number;
    avgLatencyMs: number;
  }>;
}

export interface PaginatedResult<T> {
  items: T[];
  total: number;
  limit: number;
  offset: number;
}

export interface CustomNodeSpecInput {
  id: string;
  name: string;
  description: string;
  category: string;
  icon: string;
  inputs: NodePort[];
  outputs: NodePort[];
  parameters: ParameterDefinition[];
  credentialTypes: string[];
  code: string;
  timeoutMs: number;
}

export interface CustomNodeRecord extends CustomNodeSpecInput {
  createdAt: string;
  updatedAt: string;
}

export interface CustomNodeTestResponse {
  ok: boolean;
  output?: {
    port: string;
    data: Record<string, unknown>;
  };
  error?: {
    code: string;
    category: string;
    message: string;
    fixHint: string;
  };
}

export interface N8nImportResponse {
  workflow: WorkflowDefinition;
  warnings: string[];
  stats: {
    totalNodes: number;
    mappedNodes: number;
    placeholderNodes: number;
    skippedNodes: number;
    importedEdges: number;
    warnings: number;
  };
}

export interface WorkflowTemplateStep {
  id: string;
  name: string;
  type: string;
}

export interface WorkflowTemplateItem {
  id: string;
  name: string;
  description: string;
  category: string;
  icon: string;
  tags: string[];
  nodeCount: number;
  edgeCount: number;
  steps: WorkflowTemplateStep[];
}
