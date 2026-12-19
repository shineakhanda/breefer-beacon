import type {
  AuditLogEntry,
  CredentialRecord,
  EncryptedCredentialEnvelope,
  ExecutionMode,
  ExecutionRun,
  ExecutionStatus,
  ModelPolicyConfig,
  PaginatedResult,
  PaginationParams,
  WorkflowDefinition,
  WorkflowVersion,
} from './types.js';

export interface WorkflowRepository {
  list(params: PaginationParams): Promise<PaginatedResult<WorkflowDefinition>>;
  getById(id: string): Promise<WorkflowDefinition | null>;
  save(workflow: WorkflowDefinition, versionComment?: string): Promise<WorkflowDefinition>;
  delete(id: string): Promise<boolean>;
  listVersions(
    workflowId: string,
    params: PaginationParams,
  ): Promise<PaginatedResult<WorkflowVersion>>;
  getVersion(workflowId: string, version: number): Promise<WorkflowVersion | null>;
}

export interface RunFilter extends PaginationParams {
  workflowId?: string;
  status?: ExecutionStatus;
}

export interface RunRepository {
  list(filter: RunFilter): Promise<PaginatedResult<ExecutionRun>>;
  getById(runId: string): Promise<ExecutionRun | null>;
  save(run: ExecutionRun): Promise<void>;
}

export interface CredentialRepository {
  list(params: PaginationParams): Promise<PaginatedResult<CredentialRecord>>;
  getEnvelopeById(id: string): Promise<EncryptedCredentialEnvelope | null>;
  saveEnvelope(envelope: EncryptedCredentialEnvelope): Promise<void>;
  delete(id: string): Promise<boolean>;
}

export interface SecretStore {
  listCredentials(params: PaginationParams): Promise<PaginatedResult<CredentialRecord>>;
  saveSecret(input: {
    id?: string;
    name: string;
    type: string;
    data: Record<string, string>;
  }): Promise<CredentialRecord>;
  decryptForExecution(credentialId: string): Promise<Record<string, string>>;
  deleteSecret(credentialId: string): Promise<boolean>;
}

export interface PolicyRepository {
  getPolicy(): Promise<ModelPolicyConfig>;
  savePolicy(policy: ModelPolicyConfig): Promise<void>;
}

export interface AuditLogRepository {
  append(entry: AuditLogEntry): Promise<void>;
  list(params: PaginationParams): Promise<PaginatedResult<AuditLogEntry>>;
}

export interface RunJobPayload {
  runId: string;
  workflowId: string;
  correlationId: string;
  mode: ExecutionMode;
  triggerPayload: Record<string, unknown>;
  replayFromRunId?: string;
  replayFromNodeId?: string;
}

export interface JobQueue {
  enqueueRun(payload: RunJobPayload): Promise<void>;
  subscribe(handler: (payload: RunJobPayload) => Promise<void>): void;
  close(): Promise<void>;
}
