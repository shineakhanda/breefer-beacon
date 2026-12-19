import type { Logger, TokenUsage, WorkflowEdge, WorkflowNode } from '@breefer/core';
import { BeaconError } from '@breefer/core';

export const SDK_API_VERSION = '1.0';

export type NodeCategory =
  | 'Triggers'
  | 'HTTP/API'
  | 'Data Transform'
  | 'Logic/Flow'
  | 'Files'
  | 'Database'
  | 'Messaging'
  | 'LLM'
  | 'Utility'
  | 'Custom';

export type PortDataType = 'json' | 'text' | 'binary' | 'any';

export interface NodePort {
  name: string;
  type: PortDataType;
  description?: string;
}

export type ParameterFieldType =
  'string' | 'textarea' | 'number' | 'boolean' | 'select' | 'json' | 'model';

export interface ParameterOption {
  label: string;
  value: string;
}

export interface ParameterValidation {
  min?: number;
  max?: number;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
}

export interface ParameterUiHint {
  placeholder?: string;
  helpText?: string;
  rows?: number;
  supportsTemplates?: boolean;
  providerField?: string;
}

export interface ParameterDefinition {
  name: string;
  label: string;
  type: ParameterFieldType;
  required?: boolean;
  defaultValue?: unknown;
  options?: ParameterOption[];
  validation?: ParameterValidation;
  ui?: ParameterUiHint;
}

export interface CredentialRequirement {
  type: string;
  required: boolean;
  description?: string;
}

export interface NodeExample {
  name: string;
  description?: string;
  workflow: {
    nodes: Array<Partial<WorkflowNode> & { id: string; type: string; name: string }>;
    edges: Array<Partial<WorkflowEdge> & { sourceNodeId: string; targetNodeId: string }>;
  };
}

export interface NodeStreamEvent {
  nodeId: string;
  delta: string;
  done: boolean;
}

export interface LLMProviderCapabilities {
  tools: boolean;
  vision: boolean;
  jsonMode: boolean;
  streaming: boolean;
  embeddings: boolean;
}

export interface LLMModelInfo {
  id: string;
  displayName: string;
  contextWindow: number;
  maxOutputTokens: number;
  inputCostPer1MTokensUsd: number;
  outputCostPer1MTokensUsd: number;
  capabilities: LLMProviderCapabilities;
}

export interface LLMMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface LLMGenerateRequest {
  model: string;
  messages: LLMMessage[];
  temperature?: number;
  maxTokens?: number;
  jsonMode?: boolean;
  credentials: Record<string, string>;
  signal: AbortSignal;
}

export interface LLMGenerateResponse {
  text: string;
  model: string;
  finishReason: string;
  usage: TokenUsage;
  latencyMs: number;
}

export interface LLMStreamChunk {
  delta: string;
  done: boolean;
  usage?: TokenUsage;
  finishReason?: string;
}

export interface LLMEmbedRequest {
  model: string;
  texts: string[];
  credentials: Record<string, string>;
  signal: AbortSignal;
}

export interface LLMEmbedResponse {
  embeddings: number[][];
  model: string;
  usage: TokenUsage;
}

export interface LLMProviderHealth {
  ok: boolean;
  latencyMs: number;
  message: string;
}

export interface LLMProviderAdapter {
  readonly id: string;
  readonly name: string;
  readonly credentialType: string;
  readonly models: readonly LLMModelInfo[];
  generate(request: LLMGenerateRequest): Promise<LLMGenerateResponse>;
  stream(request: LLMGenerateRequest): AsyncIterable<LLMStreamChunk>;
  embed(request: LLMEmbedRequest): Promise<LLMEmbedResponse>;
  countTokens(text: string, model: string): Promise<number>;
  healthCheck(credentials: Record<string, string>, signal: AbortSignal): Promise<LLMProviderHealth>;
}

export interface NodeExecutionContext {
  readonly runId: string;
  readonly workflowId: string;
  readonly nodeId: string;
  readonly correlationId: string;
  readonly input: Record<string, unknown>;
  readonly parameters: Record<string, unknown>;
  readonly credentials: Record<string, string>;
  readonly signal: AbortSignal;
  readonly logger: Logger;
  reportProgress(percent: number, message?: string): void;
  emitStreamChunk(delta: string, done?: boolean): void;
  getProvider(providerId: string): LLMProviderAdapter;
  assertModelAllowed(providerId: string, modelId: string): Promise<void>;
  recordTokenUsage(usage: TokenUsage, costUsd: number): void;
}

export interface NodeExecutionResult {
  port: string;
  data: Record<string, unknown>;
}

export interface TriggerPollResult {
  items: Array<Record<string, unknown>>;
  cursor?: string;
}

export interface WebhookHttpRequest {
  method: string;
  headers: Record<string, string>;
  query: Record<string, string>;
  body: unknown;
}

export interface WebhookResult {
  accepted: boolean;
  payload: Record<string, unknown>;
  statusCode?: number;
}

export interface NodeDefinition {
  readonly id: string;
  readonly name: string;
  readonly version: string;
  readonly category: NodeCategory;
  readonly icon: string;
  readonly description: string;
  readonly inputs: readonly NodePort[];
  readonly outputs: readonly NodePort[];
  readonly parameters: readonly ParameterDefinition[];
  readonly credentials: readonly CredentialRequirement[];
  readonly examples: readonly NodeExample[];
  readonly custom?: boolean;
  execute(context: NodeExecutionContext): Promise<NodeExecutionResult>;
  poll?(context: {
    parameters: Record<string, unknown>;
    credentials: Record<string, string>;
    cursor?: string;
    signal: AbortSignal;
  }): Promise<TriggerPollResult>;
  webhook?(
    request: WebhookHttpRequest,
    parameters: Record<string, unknown>,
  ): Promise<WebhookResult>;
}

export function defineNode(definition: NodeDefinition): NodeDefinition {
  if (!definition.id || !definition.name || !definition.version) {
    throw new BeaconError({
      code: 'INVALID_NODE_DEFINITION',
      category: 'validation',
      message: 'Node definition must specify id, name, and version.',
      fixHint: 'Provide non-empty id, name, and semver version in defineNode().',
    });
  }
  if (definition.examples.length === 0) {
    throw new BeaconError({
      code: 'NODE_MISSING_EXAMPLES',
      category: 'validation',
      message: `Node "${definition.id}" must include at least one working example.`,
      fixHint: 'Add an entry to the examples array in the node definition.',
    });
  }
  return Object.freeze(definition);
}

export interface CredentialFieldDefinition {
  name: string;
  label: string;
  type: 'secret' | 'string' | 'url';
  required: boolean;
  placeholder?: string;
  helpText?: string;
}

export interface CredentialTypeDefinition {
  readonly type: string;
  readonly displayName: string;
  readonly description: string;
  readonly fields: readonly CredentialFieldDefinition[];
  testConnection(
    secrets: Record<string, string>,
    signal: AbortSignal,
  ): Promise<{ ok: boolean; message: string }>;
}
