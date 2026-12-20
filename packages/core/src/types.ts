export interface RetryPolicy {
  maxAttempts: number;
  initialDelayMs: number;
  backoffFactor: number;
  maxDelayMs: number;
}

export const DEFAULT_RETRY_POLICY: RetryPolicy = {
  maxAttempts: 1,
  initialDelayMs: 500,
  backoffFactor: 2,
  maxDelayMs: 15_000,
};

export interface WorkflowNodePosition {
  x: number;
  y: number;
}

export interface WorkflowNode {
  id: string;
  type: string;
  name: string;
  position: WorkflowNodePosition;
  parameters: Record<string, unknown>;
  credentialId?: string;
  retryPolicy?: RetryPolicy;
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

export interface WorkflowSettings {
  maxExecutionTimeMs?: number;
  errorWorkflowId?: string;
}

export interface WorkflowDefinition {
  id: string;
  name: string;
  description: string;
  version: number;
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
  settings: WorkflowSettings;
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

export type ExecutionStatus =
  'pending' | 'running' | 'completed' | 'failed' | 'cancelled' | 'dry_run';

export type ExecutionMode = 'manual' | 'webhook' | 'schedule' | 'event' | 'dry_run' | 'replay';

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
}

export interface SerializedError {
  code: string;
  category: string;
  message: string;
  fixHint: string;
  retryable: boolean;
}

export interface NodeExecutionRecord {
  id: string;
  runId: string;
  nodeId: string;
  nodeType: string;
  nodeName: string;
  status: ExecutionStatus;
  attempt: number;
  startedAt: string;
  finishedAt?: string;
  durationMs?: number;
  input?: unknown;
  output?: unknown;
  error?: SerializedError;
  tokenUsage?: TokenUsage;
  costUsd?: number;
}

export interface ExecutionRun {
  id: string;
  workflowId: string;
  workflowName: string;
  workflowVersion: number;
  correlationId: string;
  status: ExecutionStatus;
  mode: ExecutionMode;
  replayFromRunId?: string;
  replayFromNodeId?: string;
  triggerPayload: Record<string, unknown>;
  startedAt: string;
  finishedAt?: string;
  durationMs?: number;
  totalTokens: number;
  totalCostUsd: number;
  error?: SerializedError;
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

export interface EncryptedCredentialEnvelope {
  id: string;
  name: string;
  type: string;
  maskedPreview: Record<string, string>;
  encryptedDek: string;
  dekIv: string;
  dekAuthTag: string;
  ciphertext: string;
  dataIv: string;
  dataAuthTag: string;
  createdAt: string;
  updatedAt: string;
}

export type PolicyEffect = 'allow' | 'deny';

export interface ModelPolicyRule {
  id: string;
  effect: PolicyEffect;
  provider: string;
  model: string;
  workflowId?: string;
  reason: string;
}

export interface ModelPolicyConfig {
  version: number;
  defaultAction: PolicyEffect;
  rules: ModelPolicyRule[];
}

export interface PolicyEvaluationResult {
  allowed: boolean;
  ruleId: string;
  reason: string;
}

export interface AuditLogEntry {
  id: string;
  eventType:
    | 'policy_denied'
    | 'policy_updated'
    | 'credential_created'
    | 'credential_deleted'
    | 'credential_accessed'
    | 'workflow_saved'
    | 'workflow_imported'
    | 'custom_node_created'
    | 'custom_node_updated'
    | 'custom_node_deleted'
    | 'backup_exported'
    | 'backup_restored';
  actor: string;
  workflowId?: string;
  resourceId?: string;
  details: Record<string, unknown>;
  timestamp: string;
}

export interface PaginationParams {
  limit: number;
  offset: number;
}

export interface PaginatedResult<T> {
  items: T[];
  total: number;
  limit: number;
  offset: number;
}
