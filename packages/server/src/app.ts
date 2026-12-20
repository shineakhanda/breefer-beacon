import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { freemem, loadavg, totalmem } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import Fastify, { type FastifyInstance, type FastifyReply } from 'fastify';
import YAML from 'yaml';
import { z } from 'zod';
import {
  BeaconError,
  toBeaconError,
  type ExecutionStatus,
  type Logger,
  type ModelPolicyConfig,
  type WorkflowDefinition,
  type WorkflowRepository,
  type RunRepository,
  type SecretStore,
  type PolicyRepository,
  type AuditLogRepository,
  type JobQueue,
} from '@breefer/core';
import {
  MCP_PROTOCOL_VERSION,
  MCP_RESOURCES,
  MCP_RESOURCE_TEMPLATES,
  MCP_TOOLS,
} from '@breefer/mcp/server';
import {
  evaluateModelPolicy,
  type ExecutionEvent,
  type MetricsCollector,
  WorkflowEngine,
} from '@breefer/engine';
import {
  validateNodeParameters,
  type CredentialRegistry,
  type NodeRegistry,
  type ProviderRegistry,
} from '@breefer/sdk';
import { buildCustomNodeDefinition } from './custom-nodes/definition.js';
import type { CustomNodeRepository } from './custom-nodes/store.js';
import type { CustomNodeSpec } from './custom-nodes/types.js';
import { convertN8nWorkflow, looksLikeN8nWorkflow } from './import/n8n.js';
import { findTemplate, WORKFLOW_TEMPLATES } from './templates.js';

const WorkflowNodeSchema = z.object({
  id: z.string().min(1),
  type: z.string().min(1),
  name: z.string().min(1),
  position: z.object({ x: z.number(), y: z.number() }),
  parameters: z.record(z.unknown()).default({}),
  credentialId: z.string().optional(),
  retryPolicy: z
    .object({
      maxAttempts: z.number().int().min(1).max(10),
      initialDelayMs: z.number().int().min(10).max(60_000),
      backoffFactor: z.number().min(1).max(5),
      maxDelayMs: z.number().int().min(10).max(300_000),
    })
    .optional(),
  continueOnError: z.boolean().optional(),
  timeoutMs: z.number().int().min(100).max(600_000).optional(),
});

const WorkflowEdgeSchema = z.object({
  id: z.string().min(1),
  sourceNodeId: z.string().min(1),
  sourcePort: z.string().min(1),
  targetNodeId: z.string().min(1),
  targetPort: z.string().min(1),
});

const SaveWorkflowBodySchema = z.object({
  id: z.string().min(1).optional(),
  name: z.string().min(1).max(200),
  description: z.string().max(2000).default(''),
  nodes: z.array(WorkflowNodeSchema),
  edges: z.array(WorkflowEdgeSchema),
  settings: z
    .object({
      maxExecutionTimeMs: z.number().int().min(100).optional(),
      errorWorkflowId: z.string().optional(),
    })
    .default({}),
  versionComment: z.string().max(300).optional(),
});

const RunWorkflowBodySchema = z.object({
  mode: z.enum(['manual', 'dry_run', 'replay']).default('manual'),
  triggerPayload: z.record(z.unknown()).default({}),
  replayFromRunId: z.string().optional(),
  replayFromNodeId: z.string().optional(),
  waitForCompletion: z.boolean().default(false),
});

const SaveCredentialBodySchema = z.object({
  name: z.string().min(1).max(120),
  type: z.string().min(1),
  data: z.record(z.string()),
});

const PolicyRuleSchema = z.object({
  id: z.string().min(1),
  effect: z.enum(['allow', 'deny']),
  provider: z.string().min(1),
  model: z.string().min(1),
  workflowId: z.string().optional(),
  reason: z.string().min(1),
});

const UpdatePolicyBodySchema = z.object({
  version: z.number().int().min(1).default(1),
  defaultAction: z.enum(['allow', 'deny']),
  rules: z.array(PolicyRuleSchema),
});

const SimulatePolicyBodySchema = z.object({
  provider: z.string().min(1).max(120),
  model: z.string().min(1).max(200),
  workflowId: z.string().max(120).default('*'),
  policy: UpdatePolicyBodySchema.optional(),
});

const BackupWorkflowSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(200),
  description: z.string().max(2000).default(''),
  nodes: z.array(WorkflowNodeSchema),
  edges: z.array(WorkflowEdgeSchema),
  settings: z
    .object({
      maxExecutionTimeMs: z.number().int().min(100).optional(),
      errorWorkflowId: z.string().optional(),
    })
    .default({}),
});

const NodePortSchema = z.object({
  name: z.string().min(1).max(80),
  type: z.enum(['json', 'text', 'binary', 'any']),
  description: z.string().max(300).optional(),
});

const ParameterOptionSchema = z.object({
  label: z.string().min(1).max(120),
  value: z.string().max(300),
});

const ParameterValidationSchema = z.object({
  min: z.number().optional(),
  max: z.number().optional(),
  minLength: z.number().int().min(0).optional(),
  maxLength: z.number().int().min(0).optional(),
  pattern: z.string().optional(),
});

const ParameterUiSchema = z.object({
  placeholder: z.string().max(300).optional(),
  helpText: z.string().max(500).optional(),
  rows: z.number().int().min(1).max(40).optional(),
  supportsTemplates: z.boolean().optional(),
  providerField: z.string().max(80).optional(),
});

const ParameterDefinitionSchema = z.object({
  name: z.string().min(1).max(80),
  label: z.string().min(1).max(120),
  type: z.enum(['string', 'textarea', 'number', 'boolean', 'select', 'json', 'model']),
  required: z.boolean().optional(),
  defaultValue: z.unknown().optional(),
  options: z.array(ParameterOptionSchema).optional(),
  validation: ParameterValidationSchema.optional(),
  ui: ParameterUiSchema.optional(),
});

const CustomNodeSpecSchema = z.object({
  id: z
    .string()
    .min(2)
    .max(80)
    .regex(
      /^(?!breefer\.)[a-zA-Z][a-zA-Z0-9._-]*$/,
      'Custom node IDs must not start with "breefer." and may only contain letters, numbers, dots, underscores, and dashes.',
    ),
  name: z.string().min(1).max(120),
  description: z.string().max(2000).default(''),
  category: z
    .enum([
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
    ])
    .default('Custom'),
  icon: z.string().min(1).max(40).default('puzzle'),
  inputs: z
    .array(NodePortSchema)
    .max(10)
    .default([{ name: 'main', type: 'json' }]),
  outputs: z
    .array(NodePortSchema)
    .max(10)
    .default([{ name: 'main', type: 'json' }]),
  parameters: z.array(ParameterDefinitionSchema).max(100).default([]),
  credentialTypes: z.array(z.string().min(1).max(80)).max(10).default([]),
  code: z.string().min(1).max(50_000),
  timeoutMs: z.number().int().min(50).max(30_000).default(2_000),
});

const TestCustomNodeBodySchema = z.object({
  id: z.string().optional(),
  spec: z.unknown().optional(),
  input: z.record(z.unknown()).default({}),
  parameters: z.record(z.unknown()).default({}),
});

const BackupSnapshotSchema = z.object({
  format: z.literal('breefer.backup/v1'),
  exportedAt: z.string().optional(),
  workflows: z.array(BackupWorkflowSchema).default([]),
  customNodes: z.array(CustomNodeSpecSchema).default([]),
  modelPolicy: UpdatePolicyBodySchema.optional(),
});

function parseImportSource(rawBody: unknown): { source: unknown; name?: string } {
  let source: unknown = rawBody;
  let name: string | undefined;

  if (rawBody && typeof rawBody === 'object' && !Array.isArray(rawBody)) {
    const rec = rawBody as Record<string, unknown>;
    if (typeof rec['name'] === 'string' && rec['name'].trim().length > 0) {
      name = rec['name'].trim();
    }
    if ('workflow' in rec) {
      source = rec['workflow'];
    } else if (typeof rec['json'] === 'string') {
      source = rec['json'];
    } else if (typeof rec['yaml'] === 'string') {
      source = rec['yaml'];
    } else if (typeof rec['data'] === 'string') {
      source = rec['data'];
    } else if (rec['data'] !== undefined && typeof rec['data'] === 'object') {
      source = rec['data'];
    }
  }

  if (typeof source === 'string') {
    try {
      source = YAML.parse(source) as unknown;
    } catch (err) {
      throw new BeaconError({
        code: 'INVALID_WORKFLOW_DOCUMENT',
        category: 'validation',
        message: 'The provided workflow text could not be parsed as JSON or YAML.',
        fixHint: 'Paste a valid n8n workflow JSON export or Breefer workflow YAML and try again.',
        cause: err,
      });
    }
  }

  return name !== undefined ? { source, name } : { source };
}

function parsePagination(query: Record<string, unknown>): { limit: number; offset: number } {
  const rawLimit = Number(query['limit'] ?? 25);
  const rawOffset = Number(query['offset'] ?? 0);
  const limit = Number.isFinite(rawLimit) ? Math.min(100, Math.max(1, Math.trunc(rawLimit))) : 25;
  const offset = Number.isFinite(rawOffset) ? Math.max(0, Math.trunc(rawOffset)) : 0;
  return { limit, offset };
}

function statusCodeForBeaconError(err: BeaconError): number {
  switch (err.category) {
    case 'validation':
      return 400;
    case 'auth':
      return 401;
    case 'policy_denied':
      return 403;
    case 'not_found':
      return 404;
    case 'rate_limit':
      return 429;
    default:
      return 500;
  }
}

export interface ServerSystemInfo {
  dbPath?: string;
  policyPath?: string;
  webDistDir?: string;
  mcpEntryPath?: string;
  startedAt?: string;
  schedulerEnabled?: boolean;
}

export interface ServerAppDeps {
  workflowRepository: WorkflowRepository;
  runRepository: RunRepository;
  secretStore: SecretStore;
  policyRepository: PolicyRepository;
  auditLogRepository: AuditLogRepository;
  nodeRegistry: NodeRegistry;
  providerRegistry: ProviderRegistry;
  credentialRegistry: CredentialRegistry;
  customNodeRepository: CustomNodeRepository;
  jobQueue: JobQueue;
  metrics: MetricsCollector;
  logger: Logger;
  corsOrigin?: string;
  maxNodesPerWorkflow?: number;
  systemInfo?: ServerSystemInfo;
}

function safeFileSize(filePath: string | undefined): number | null {
  if (!filePath) return null;
  try {
    const stats = statSync(filePath);
    return stats.isFile() ? stats.size : null;
  } catch {
    return null;
  }
}

export async function createServerApp(deps: ServerAppDeps): Promise<FastifyInstance> {
  const app = Fastify({ logger: false });
  const corsOrigin =
    deps.corsOrigin ?? process.env['BREEFER_CORS_ORIGIN'] ?? 'http://localhost:5173';

  await app.register(cors, {
    origin: corsOrigin,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'X-Breefer-CSRF', 'X-Correlation-Id'],
  });

  await app.register(rateLimit, {
    max: 300,
    timeWindow: '1 minute',
  });

  // CSRF check for browser-originated state-changing requests
  app.addHook('onRequest', async (request, reply) => {
    const method = request.method.toUpperCase();
    if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
      return;
    }
    const origin = request.headers.origin;
    const host = request.headers.host;
    const sameOrigin = host ? [`http://${host}`, `https://${host}`] : [];
    if (origin && origin !== corsOrigin && origin !== 'null' && !sameOrigin.includes(origin)) {
      return reply.code(403).send({
        code: 'CSRF_ORIGIN_MISMATCH',
        category: 'auth',
        message: `Blocked state-changing request from disallowed origin "${origin}".`,
        fixHint: 'Ensure BREEFER_CORS_ORIGIN matches your UI origin.',
      });
    }
  });

  const engine = new WorkflowEngine({
    nodeRegistry: deps.nodeRegistry,
    providerRegistry: deps.providerRegistry,
    secretStore: deps.secretStore,
    runRepository: deps.runRepository,
    policyRepository: deps.policyRepository,
    auditLogRepository: deps.auditLogRepository,
    logger: deps.logger,
    metrics: deps.metrics,
    ...(deps.maxNodesPerWorkflow !== undefined
      ? { maxNodesPerWorkflow: deps.maxNodesPerWorkflow }
      : {}),
  });

  const activeRunControllers = new Map<string, AbortController>();
  const runEventListeners = new Map<string, Set<(event: ExecutionEvent) => void>>();
  const runBufferedEvents = new Map<string, ExecutionEvent[]>();

  const emitRunEvent = (runId: string, event: ExecutionEvent): void => {
    const buf = runBufferedEvents.get(runId) ?? [];
    buf.push(event);
    if (buf.length > 500) buf.shift();
    runBufferedEvents.set(runId, buf);

    const listeners = runEventListeners.get(runId);
    if (listeners) {
      for (const listener of listeners) {
        listener(event);
      }
    }
  };

  deps.jobQueue.subscribe(async (payload) => {
    const workflow = await deps.workflowRepository.getById(payload.workflowId);
    if (!workflow) {
      return;
    }
    const controller = new AbortController();
    activeRunControllers.set(payload.runId, controller);

    try {
      await engine.execute(workflow, {
        runId: payload.runId,
        correlationId: payload.correlationId,
        mode: payload.mode,
        triggerPayload: payload.triggerPayload,
        ...(payload.replayFromRunId ? { replayFromRunId: payload.replayFromRunId } : {}),
        ...(payload.replayFromNodeId ? { replayFromNodeId: payload.replayFromNodeId } : {}),
        signal: controller.signal,
        onEvent: (event) => emitRunEvent(payload.runId, event),
      });
    } finally {
      activeRunControllers.delete(payload.runId);
    }
  });

  app.setErrorHandler((err, _request, reply) => {
    if (err instanceof BeaconError) {
      return reply.code(statusCodeForBeaconError(err)).send(err.toJSON());
    }
    if (err instanceof z.ZodError) {
      return reply.code(400).send({
        code: 'VALIDATION_ERROR',
        category: 'validation',
        message: err.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
        fixHint: 'Check the request fields and retry.',
        retryable: false,
      });
    }
    const statusCode =
      typeof (err as { statusCode?: number }).statusCode === 'number'
        ? (err as { statusCode: number }).statusCode
        : 500;
    return reply.code(statusCode).send({
      code: 'INTERNAL_SERVER_ERROR',
      category: 'unknown',
      message: err instanceof Error ? err.message : 'Unexpected server error',
      fixHint: 'Check server logs for the correlation ID.',
      retryable: false,
    });
  });

  // Health & Metrics
  app.get('/api/health', async () => ({
    status: 'ok',
    version: '0.1.0',
    timestamp: new Date().toISOString(),
  }));

  app.get('/api/metrics', async (_req, reply) => {
    return reply
      .header('Content-Type', 'text/plain; version=0.0.4; charset=utf-8')
      .send(deps.metrics.toPrometheusText());
  });

  // Catalogs
  app.get('/api/catalog/nodes', async () => ({
    items: deps.nodeRegistry.list().map((n) => ({
      id: n.id,
      name: n.name,
      version: n.version,
      category: n.category,
      icon: n.icon,
      description: n.description,
      inputs: n.inputs,
      outputs: n.outputs,
      parameters: n.parameters,
      credentials: n.credentials,
      examples: n.examples,
      custom: n.custom ?? false,
    })),
  }));

  app.get('/api/catalog/providers', async (request) => {
    const query = request.query as Record<string, unknown>;
    const workflowId = typeof query['workflowId'] === 'string' ? query['workflowId'] : '*';
    const policy = await deps.policyRepository.getPolicy();

    return {
      items: deps.providerRegistry.list().map((p) => ({
        id: p.id,
        name: p.name,
        credentialType: p.credentialType,
        models: p.models.map((m) => ({
          ...m,
          policy: evaluateModelPolicy(policy, {
            provider: p.id,
            model: m.id,
            workflowId,
          }),
        })),
      })),
    };
  });

  app.get('/api/catalog/credentials', async () => ({
    items: deps.credentialRegistry.list(),
  }));

  // Workflow templates gallery
  app.get('/api/templates', async () => ({
    items: WORKFLOW_TEMPLATES.map((template) => ({
      id: template.id,
      name: template.name,
      description: template.description,
      category: template.category,
      icon: template.icon,
      tags: template.tags,
      nodeCount: template.nodes.length,
      edgeCount: template.edges.length,
      steps: template.nodes.map((n) => ({ id: n.id, name: n.name, type: n.type })),
    })),
  }));

  app.post('/api/templates/:id/create', async (request, reply) => {
    const { id } = request.params as { id: string };
    const template = findTemplate(id);
    if (!template) {
      return reply.code(404).send({
        code: 'TEMPLATE_NOT_FOUND',
        category: 'not_found',
        message: `Workflow template "${id}" was not found.`,
        fixHint: 'Refresh the Discover templates gallery and pick an available template.',
      });
    }
    const now = new Date().toISOString();
    const saved = await deps.workflowRepository.save(
      {
        id: randomUUID(),
        name: template.name,
        description: template.description,
        version: 1,
        nodes: structuredClone(template.nodes),
        edges: structuredClone(template.edges),
        settings: {},
        createdAt: now,
        updatedAt: now,
      },
      `Created from template: ${template.name}`,
    );
    await deps.auditLogRepository.append({
      id: randomUUID(),
      eventType: 'workflow_saved',
      actor: 'api',
      workflowId: saved.id,
      details: { templateId: template.id, name: saved.name },
      timestamp: new Date().toISOString(),
    });
    return reply.code(201).send(saved);
  });

  // Workflows CRUD + Versions + YAML
  app.get('/api/workflows', async (request) => {
    const pagination = parsePagination(request.query as Record<string, unknown>);
    return deps.workflowRepository.list(pagination);
  });

  app.get('/api/workflows/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const wf = await deps.workflowRepository.getById(id);
    if (!wf) {
      return reply.code(404).send({
        code: 'WORKFLOW_NOT_FOUND',
        category: 'not_found',
        message: `Workflow "${id}" was not found.`,
        fixHint: 'Select an existing workflow or create a new one.',
      });
    }
    return wf;
  });

  app.post('/api/workflows', async (request, reply) => {
    const parsed = SaveWorkflowBodySchema.parse(request.body);
    const now = new Date().toISOString();
    const id = parsed.id ?? randomUUID();

    const def: WorkflowDefinition = {
      id,
      name: parsed.name,
      description: parsed.description,
      version: 1,
      nodes: parsed.nodes.map((n) => ({
        ...n,
        ...(n.credentialId ? { credentialId: n.credentialId } : {}),
        ...(n.retryPolicy ? { retryPolicy: n.retryPolicy } : {}),
        ...(n.continueOnError !== undefined ? { continueOnError: n.continueOnError } : {}),
        ...(n.timeoutMs !== undefined ? { timeoutMs: n.timeoutMs } : {}),
      })) as WorkflowDefinition['nodes'],
      edges: parsed.edges,
      settings: parsed.settings as WorkflowDefinition['settings'],
      createdAt: now,
      updatedAt: now,
    };

    const saved = await deps.workflowRepository.save(
      def,
      parsed.versionComment ?? 'Created workflow',
    );
    await deps.auditLogRepository.append({
      id: randomUUID(),
      eventType: 'workflow_saved',
      actor: 'api',
      workflowId: saved.id,
      details: { version: saved.version, name: saved.name },
      timestamp: new Date().toISOString(),
    });
    return reply.code(201).send(saved);
  });

  app.put('/api/workflows/:id', async (request) => {
    const { id } = request.params as { id: string };
    const parsed = SaveWorkflowBodySchema.parse(request.body);
    const existing = await deps.workflowRepository.getById(id);
    const now = new Date().toISOString();

    const def: WorkflowDefinition = {
      id,
      name: parsed.name,
      description: parsed.description,
      version: existing?.version ?? 1,
      nodes: parsed.nodes as WorkflowDefinition['nodes'],
      edges: parsed.edges,
      settings: parsed.settings as WorkflowDefinition['settings'],
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };

    const saved = await deps.workflowRepository.save(
      def,
      parsed.versionComment ?? 'Updated workflow',
    );
    await deps.auditLogRepository.append({
      id: randomUUID(),
      eventType: 'workflow_saved',
      actor: 'api',
      workflowId: saved.id,
      details: { version: saved.version, name: saved.name },
      timestamp: new Date().toISOString(),
    });
    return saved;
  });

  app.delete('/api/workflows/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const deleted = await deps.workflowRepository.delete(id);
    if (!deleted) {
      return reply.code(404).send({
        code: 'WORKFLOW_NOT_FOUND',
        category: 'not_found',
        message: `Workflow "${id}" was not found.`,
        fixHint: 'Refresh your workflow list.',
      });
    }
    return { deleted: true, id };
  });

  app.get('/api/workflows/:id/versions', async (request) => {
    const { id } = request.params as { id: string };
    const pagination = parsePagination(request.query as Record<string, unknown>);
    return deps.workflowRepository.listVersions(id, pagination);
  });

  app.post('/api/workflows/:id/rollback', async (request, reply) => {
    const { id } = request.params as { id: string };
    const body = z.object({ version: z.number().int().min(1) }).parse(request.body);
    const targetVersion = await deps.workflowRepository.getVersion(id, body.version);
    if (!targetVersion) {
      return reply.code(404).send({
        code: 'VERSION_NOT_FOUND',
        category: 'not_found',
        message: `Version ${body.version} of workflow "${id}" was not found.`,
        fixHint: 'Choose an available version from Version History.',
      });
    }
    return deps.workflowRepository.save(
      targetVersion.definition,
      `Rolled back to v${body.version}`,
    );
  });

  app.get('/api/workflows/:id/export', async (request, reply) => {
    const { id } = request.params as { id: string };
    const wf = await deps.workflowRepository.getById(id);
    if (!wf) {
      return reply.code(404).send({
        code: 'WORKFLOW_NOT_FOUND',
        category: 'not_found',
        message: `Workflow "${id}" was not found.`,
        fixHint: 'Select a valid workflow before exporting.',
      });
    }
    const yamlText = YAML.stringify({
      schema: 'breefer-beacon/workflow/v1',
      name: wf.name,
      description: wf.description,
      settings: wf.settings,
      nodes: wf.nodes,
      edges: wf.edges,
    });
    return reply.header('Content-Type', 'application/yaml; charset=utf-8').send(yamlText);
  });

  app.post('/api/workflows/import', async (request, reply) => {
    const body = z.object({ yaml: z.string().min(1) }).parse(request.body);
    let doc: unknown;
    try {
      doc = YAML.parse(body.yaml);
    } catch (err) {
      throw new BeaconError({
        code: 'INVALID_WORKFLOW_YAML',
        category: 'validation',
        message: 'Provided workflow YAML could not be parsed.',
        fixHint: 'Fix YAML syntax errors and import again.',
        cause: err,
      });
    }

    if (looksLikeN8nWorkflow(doc)) {
      const converted = convertN8nWorkflow(doc);
      const now = new Date().toISOString();
      const saved = await deps.workflowRepository.save(
        {
          id: randomUUID(),
          name: converted.name,
          description: converted.description,
          version: 1,
          nodes: converted.nodes,
          edges: converted.edges,
          settings: converted.settings,
          createdAt: now,
          updatedAt: now,
        },
        'Imported from n8n',
      );
      await deps.auditLogRepository.append({
        id: randomUUID(),
        eventType: 'workflow_imported',
        actor: 'api',
        workflowId: saved.id,
        details: { source: 'n8n', stats: converted.stats, warningCount: converted.warnings.length },
        timestamp: new Date().toISOString(),
      });
      return reply.code(201).send(saved);
    }

    const parsed = SaveWorkflowBodySchema.parse(doc);
    const now = new Date().toISOString();
    const saved = await deps.workflowRepository.save(
      {
        id: parsed.id ?? randomUUID(),
        name: parsed.name,
        description: parsed.description,
        version: 1,
        nodes: parsed.nodes as WorkflowDefinition['nodes'],
        edges: parsed.edges,
        settings: parsed.settings as WorkflowDefinition['settings'],
        createdAt: now,
        updatedAt: now,
      },
      'Imported from YAML',
    );
    return reply.code(201).send(saved);
  });

  // n8n workflow import (JSON/YAML export with nodes + connections)
  app.post('/api/workflows/import-n8n', async (request, reply) => {
    const { source, name } = parseImportSource(request.body);
    const result = convertN8nWorkflow(source, name !== undefined ? { name } : {});
    const now = new Date().toISOString();
    const saved = await deps.workflowRepository.save(
      {
        id: randomUUID(),
        name: result.name,
        description: result.description,
        version: 1,
        nodes: result.nodes,
        edges: result.edges,
        settings: result.settings,
        createdAt: now,
        updatedAt: now,
      },
      'Imported from n8n',
    );
    await deps.auditLogRepository.append({
      id: randomUUID(),
      eventType: 'workflow_imported',
      actor: 'api',
      workflowId: saved.id,
      details: { source: 'n8n', stats: result.stats, warningCount: result.warnings.length },
      timestamp: new Date().toISOString(),
    });
    return reply.code(201).send({
      workflow: saved,
      warnings: result.warnings,
      stats: result.stats,
    });
  });

  // Custom node management
  app.get('/api/custom-nodes', async () => ({
    items: await deps.customNodeRepository.list(),
  }));

  app.get('/api/custom-nodes/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const record = await deps.customNodeRepository.getById(id);
    if (!record) {
      return reply.code(404).send({
        code: 'CUSTOM_NODE_NOT_FOUND',
        category: 'not_found',
        message: `Custom node "${id}" was not found.`,
        fixHint: 'Refresh the custom node list or create a new custom node.',
      });
    }
    return record;
  });

  app.post('/api/custom-nodes', async (request, reply) => {
    const parsed = CustomNodeSpecSchema.parse(request.body);
    const spec = parsed as unknown as CustomNodeSpec;
    if (await deps.customNodeRepository.getById(spec.id)) {
      throw new BeaconError({
        code: 'DUPLICATE_CUSTOM_NODE_ID',
        category: 'validation',
        message: `Custom node "${spec.id}" already exists.`,
        fixHint: 'Choose a unique node ID or update the existing custom node with PUT.',
      });
    }
    const definition = buildCustomNodeDefinition({
      ...spec,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    deps.nodeRegistry.register(definition);
    const saved = await deps.customNodeRepository.save(spec);
    await deps.auditLogRepository.append({
      id: randomUUID(),
      eventType: 'custom_node_created',
      actor: 'api',
      resourceId: spec.id,
      details: { name: spec.name, category: spec.category },
      timestamp: new Date().toISOString(),
    });
    return reply.code(201).send(saved);
  });

  app.put('/api/custom-nodes/:id', async (request) => {
    const { id } = request.params as { id: string };
    const existing = await deps.customNodeRepository.getById(id);
    if (!existing) {
      throw new BeaconError({
        code: 'CUSTOM_NODE_NOT_FOUND',
        category: 'not_found',
        message: `Custom node "${id}" was not found.`,
        fixHint: 'Create the custom node first with POST /api/custom-nodes.',
      });
    }
    const parsed = CustomNodeSpecSchema.parse(request.body);
    const spec: CustomNodeSpec = { ...(parsed as unknown as CustomNodeSpec), id };
    const definition = buildCustomNodeDefinition({
      ...spec,
      createdAt: existing.createdAt,
      updatedAt: new Date().toISOString(),
    });
    deps.nodeRegistry.replace(definition);
    const saved = await deps.customNodeRepository.save(spec, existing.createdAt);
    await deps.auditLogRepository.append({
      id: randomUUID(),
      eventType: 'custom_node_updated',
      actor: 'api',
      resourceId: spec.id,
      details: { name: spec.name, category: spec.category },
      timestamp: new Date().toISOString(),
    });
    return saved;
  });

  app.delete('/api/custom-nodes/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const deleted = await deps.customNodeRepository.delete(id);
    if (!deleted) {
      return reply.code(404).send({
        code: 'CUSTOM_NODE_NOT_FOUND',
        category: 'not_found',
        message: `Custom node "${id}" was not found.`,
        fixHint: 'Refresh the custom node list.',
      });
    }
    deps.nodeRegistry.unregister(id);
    await deps.auditLogRepository.append({
      id: randomUUID(),
      eventType: 'custom_node_deleted',
      actor: 'api',
      resourceId: id,
      details: {},
      timestamp: new Date().toISOString(),
    });
    return { deleted: true, id };
  });

  app.post('/api/custom-nodes/test', async (request, reply) => {
    const body = TestCustomNodeBodySchema.parse(request.body ?? {});
    let spec: CustomNodeSpec | null = null;

    if (body.spec !== undefined) {
      spec = CustomNodeSpecSchema.parse(body.spec) as unknown as CustomNodeSpec;
    } else if (body.id) {
      spec = await deps.customNodeRepository.getById(body.id);
    }

    if (!spec) {
      return reply.code(404).send({
        code: 'CUSTOM_NODE_NOT_FOUND',
        category: 'not_found',
        message: 'Provide an existing custom node id or a node spec to test.',
        fixHint: 'Save the custom node first or include the full spec in the test request.',
      });
    }

    const now = new Date().toISOString();
    let definition;
    try {
      definition = buildCustomNodeDefinition({ ...spec, createdAt: now, updatedAt: now });
    } catch (err) {
      const beaconErr = toBeaconError(err);
      return reply.code(400).send({
        ok: false,
        error: {
          code: beaconErr.code,
          category: beaconErr.category,
          message: beaconErr.message,
          fixHint: beaconErr.fixHint,
        },
      });
    }

    try {
      const validatedParams = validateNodeParameters(
        spec.id,
        definition.parameters,
        body.parameters,
      );
      const result = await definition.execute({
        runId: 'custom-node-test',
        workflowId: 'custom-node-test',
        nodeId: spec.id,
        correlationId: 'custom-node-test',
        input: body.input,
        parameters: validatedParams,
        credentials: {},
        signal: AbortSignal.timeout(spec.timeoutMs + 1000),
        logger: deps.logger.child({ nodeId: spec.id }),
        reportProgress: () => {},
        emitStreamChunk: () => {},
        getProvider: () => {
          throw new BeaconError({
            code: 'PROVIDER_NOT_AVAILABLE',
            category: 'not_found',
            message: 'LLM providers are not available inside isolated custom node tests.',
            fixHint: 'Run a workflow to test custom nodes that call providers.',
          });
        },
        assertModelAllowed: async () => {},
        recordTokenUsage: () => {},
      });
      return { ok: true, output: result };
    } catch (err) {
      const beaconErr = toBeaconError(err);
      return reply.code(200).send({
        ok: false,
        error: {
          code: beaconErr.code,
          category: beaconErr.category,
          message: beaconErr.message,
          fixHint: beaconErr.fixHint,
        },
      });
    }
  });

  // Inbound Webhook Trigger Endpoint
  const handleWebhook = async (
    request: {
      params: unknown;
      method: string;
      headers: Record<string, string | string[] | undefined>;
      query: unknown;
      body: unknown;
    },
    reply: { code: (n: number) => { send: (payload: unknown) => unknown } },
  ) => {
    const { workflowId } = request.params as { workflowId: string };
    const workflow = await deps.workflowRepository.getById(workflowId);
    if (!workflow) {
      return reply.code(404).send({
        code: 'WORKFLOW_NOT_FOUND',
        category: 'not_found',
        message: `Workflow "${workflowId}" was not found.`,
        fixHint: 'Verify the webhook workflowId.',
      });
    }

    const triggerNode = workflow.nodes.find((n) => n.type === 'breefer.webhookTrigger');
    if (!triggerNode) {
      return reply.code(400).send({
        code: 'WEBHOOK_TRIGGER_MISSING',
        category: 'validation',
        message: `Workflow "${workflow.name}" does not contain a Webhook Trigger node.`,
        fixHint: 'Add a Webhook Trigger node to the workflow and save it.',
      });
    }

    const nodeDef = deps.nodeRegistry.get(triggerNode.type);
    if (!nodeDef.webhook) {
      return reply.code(400).send({
        code: 'WEBHOOK_HANDLER_MISSING',
        category: 'validation',
        message: `Node "${triggerNode.type}" does not expose a webhook handler.`,
        fixHint: 'Use breefer.webhookTrigger for webhook endpoints.',
      });
    }

    const normalizedHeaders: Record<string, string> = {};
    for (const [k, v] of Object.entries(request.headers)) {
      if (typeof v === 'string') normalizedHeaders[k.toLowerCase()] = v;
      else if (Array.isArray(v) && v[0]) normalizedHeaders[k.toLowerCase()] = v[0];
    }

    const normalizedQuery: Record<string, string> = {};
    if (request.query && typeof request.query === 'object') {
      for (const [k, v] of Object.entries(request.query as Record<string, unknown>)) {
        if (typeof v === 'string') normalizedQuery[k] = v;
      }
    }

    const result = await nodeDef.webhook(
      {
        method: request.method,
        headers: normalizedHeaders,
        query: normalizedQuery,
        body: request.body,
      },
      triggerNode.parameters,
    );

    if (!result.accepted) {
      return reply.code(result.statusCode ?? 401).send(result.payload);
    }

    const correlationId =
      typeof request.headers['x-correlation-id'] === 'string'
        ? request.headers['x-correlation-id']
        : randomUUID();
    const runId = randomUUID();

    await deps.jobQueue.enqueueRun({
      runId,
      workflowId: workflow.id,
      correlationId,
      mode: 'webhook',
      triggerPayload: result.payload,
    });

    return reply.code(result.statusCode ?? 202).send({
      accepted: true,
      runId,
      workflowId: workflow.id,
      correlationId,
    });
  };

  app.post('/api/webhooks/:workflowId', handleWebhook);
  app.get('/api/webhooks/:workflowId', handleWebhook);

  // Execution & Streaming
  app.post('/api/workflows/:id/run', async (request, reply) => {
    const { id } = request.params as { id: string };
    const workflow = await deps.workflowRepository.getById(id);
    if (!workflow) {
      return reply.code(404).send({
        code: 'WORKFLOW_NOT_FOUND',
        category: 'not_found',
        message: `Workflow "${id}" was not found.`,
        fixHint: 'Save the workflow before running it.',
      });
    }

    const body = RunWorkflowBodySchema.parse(request.body ?? {});
    const correlationId =
      typeof request.headers['x-correlation-id'] === 'string'
        ? request.headers['x-correlation-id']
        : randomUUID();
    const runId = randomUUID();

    if (body.waitForCompletion) {
      const controller = new AbortController();
      activeRunControllers.set(runId, controller);
      try {
        const run = await engine.execute(workflow, {
          runId,
          correlationId,
          mode: body.mode,
          triggerPayload: body.triggerPayload,
          ...(body.replayFromRunId ? { replayFromRunId: body.replayFromRunId } : {}),
          ...(body.replayFromNodeId ? { replayFromNodeId: body.replayFromNodeId } : {}),
          signal: controller.signal,
          onEvent: (event) => emitRunEvent(runId, event),
        });
        return reply.code(200).send(run);
      } finally {
        activeRunControllers.delete(runId);
      }
    }

    await deps.jobQueue.enqueueRun({
      runId,
      workflowId: workflow.id,
      correlationId,
      mode: body.mode,
      triggerPayload: body.triggerPayload,
      ...(body.replayFromRunId ? { replayFromRunId: body.replayFromRunId } : {}),
      ...(body.replayFromNodeId ? { replayFromNodeId: body.replayFromNodeId } : {}),
    });

    return reply.code(202).send({
      runId,
      workflowId: workflow.id,
      correlationId,
      status: 'pending',
    });
  });

  app.get('/api/runs', async (request) => {
    const query = request.query as Record<string, unknown>;
    const pagination = parsePagination(query);
    const workflowId = typeof query['workflowId'] === 'string' ? query['workflowId'] : undefined;
    const status =
      typeof query['status'] === 'string' ? (query['status'] as ExecutionStatus) : undefined;
    return deps.runRepository.list({
      ...pagination,
      ...(workflowId ? { workflowId } : {}),
      ...(status ? { status } : {}),
    });
  });

  app.get('/api/runs/:runId', async (request, reply) => {
    const { runId } = request.params as { runId: string };
    const run = await deps.runRepository.getById(runId);
    if (!run) {
      return reply.code(404).send({
        code: 'RUN_NOT_FOUND',
        category: 'not_found',
        message: `Run "${runId}" was not found.`,
        fixHint: 'Check the run ID in Run History.',
      });
    }
    return run;
  });

  app.post('/api/runs/:runId/cancel', async (request) => {
    const { runId } = request.params as { runId: string };
    const controller = activeRunControllers.get(runId);
    if (!controller) {
      return { cancelled: false, reason: 'Run is not currently active.' };
    }
    controller.abort(
      new BeaconError({
        code: 'USER_CANCELLED',
        category: 'cancelled',
        message: 'Execution cancelled by user.',
        fixHint: 'Re-run when ready.',
      }),
    );
    return { cancelled: true, runId };
  });

  app.get('/api/runs/:runId/stream', async (request, reply) => {
    const { runId } = request.params as { runId: string };
    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    });

    const writeEvent = (ev: ExecutionEvent) => {
      reply.raw.write(`event: ${ev.type}\n`);
      reply.raw.write(`data: ${JSON.stringify(ev)}\n\n`);
    };

    const existingBuffer = runBufferedEvents.get(runId) ?? [];
    for (const ev of existingBuffer) {
      writeEvent(ev);
    }

    const existingRun = await deps.runRepository.getById(runId);
    if (
      existingRun &&
      (existingRun.status === 'completed' ||
        existingRun.status === 'failed' ||
        existingRun.status === 'cancelled' ||
        existingRun.status === 'dry_run')
    ) {
      if (!existingBuffer.some((e) => e.type === 'run:completed')) {
        writeEvent({ type: 'run:completed', run: existingRun });
      }
      reply.raw.end();
      return;
    }

    const listeners = runEventListeners.get(runId) ?? new Set<(event: ExecutionEvent) => void>();
    const listener = (ev: ExecutionEvent) => {
      writeEvent(ev);
      if (ev.type === 'run:completed') {
        listeners.delete(listener);
        reply.raw.end();
      }
    };
    listeners.add(listener);
    runEventListeners.set(runId, listeners);

    request.raw.on('close', () => {
      listeners.delete(listener);
    });
  });

  // Cost & Latency Analytics Dashboard (real run aggregation)
  app.get('/api/analytics/costs', async () => {
    const runsPage = await deps.runRepository.list({ limit: 100, offset: 0 });
    const byWorkflow = new Map<
      string,
      {
        workflowId: string;
        workflowName: string;
        runs: number;
        tokens: number;
        costUsd: number;
        avgDurationMs: number;
        totalDurationMs: number;
      }
    >();
    const byModel = new Map<
      string,
      {
        provider: string;
        model: string;
        calls: number;
        tokens: number;
        costUsd: number;
        totalLatencyMs: number;
      }
    >();

    let totalCostUsd = 0;
    let totalTokens = 0;

    for (const run of runsPage.items) {
      totalCostUsd += run.totalCostUsd;
      totalTokens += run.totalTokens;

      const wfEntry = byWorkflow.get(run.workflowId) ?? {
        workflowId: run.workflowId,
        workflowName: run.workflowName,
        runs: 0,
        tokens: 0,
        costUsd: 0,
        avgDurationMs: 0,
        totalDurationMs: 0,
      };
      wfEntry.runs += 1;
      wfEntry.tokens += run.totalTokens;
      wfEntry.costUsd = Number((wfEntry.costUsd + run.totalCostUsd).toFixed(8));
      wfEntry.totalDurationMs += run.durationMs ?? 0;
      wfEntry.avgDurationMs = Math.round(wfEntry.totalDurationMs / wfEntry.runs);
      byWorkflow.set(run.workflowId, wfEntry);

      for (const ne of run.nodeExecutions) {
        if (ne.tokenUsage && ne.output && typeof ne.output === 'object') {
          const out = ne.output as Record<string, unknown>;
          const provider = typeof out['provider'] === 'string' ? out['provider'] : 'unknown';
          const model = typeof out['model'] === 'string' ? out['model'] : 'unknown';
          const key = `${provider}/${model}`;
          const mEntry = byModel.get(key) ?? {
            provider,
            model,
            calls: 0,
            tokens: 0,
            costUsd: 0,
            totalLatencyMs: 0,
          };
          mEntry.calls += 1;
          mEntry.tokens += ne.tokenUsage.totalTokens;
          mEntry.costUsd = Number((mEntry.costUsd + (ne.costUsd ?? 0)).toFixed(8));
          mEntry.totalLatencyMs += ne.durationMs ?? 0;
          byModel.set(key, mEntry);
        }
      }
    }

    return {
      totalRunsSampled: runsPage.items.length,
      totalTokens,
      totalCostUsd: Number(totalCostUsd.toFixed(8)),
      byWorkflow: Array.from(byWorkflow.values()),
      byModel: Array.from(byModel.values()).map((m) => ({
        ...m,
        avgLatencyMs: m.calls > 0 ? Math.round(m.totalLatencyMs / m.calls) : 0,
      })),
    };
  });

  // Credentials (write-only secrets)
  app.get('/api/credentials', async (request) => {
    const pagination = parsePagination(request.query as Record<string, unknown>);
    return deps.secretStore.listCredentials(pagination);
  });

  app.post('/api/credentials', async (request, reply) => {
    const body = SaveCredentialBodySchema.parse(request.body);
    const credType = deps.credentialRegistry.get(body.type);
    for (const field of credType.fields) {
      if (field.required && !body.data[field.name]?.trim()) {
        throw new BeaconError({
          code: 'MISSING_CREDENTIAL_FIELD',
          category: 'validation',
          message: `Credential field "${field.label}" is required.`,
          fixHint: `Fill in "${field.label}" and save again.`,
        });
      }
    }
    const created = await deps.secretStore.saveSecret({
      name: body.name,
      type: body.type,
      data: body.data,
    });
    await deps.auditLogRepository.append({
      id: randomUUID(),
      eventType: 'credential_created',
      actor: 'api',
      resourceId: created.id,
      details: { name: created.name, type: created.type },
      timestamp: new Date().toISOString(),
    });
    return reply.code(201).send(created);
  });

  app.post('/api/credentials/:id/test', async (request) => {
    const { id } = request.params as { id: string };
    const list = await deps.secretStore.listCredentials({ limit: 100, offset: 0 });
    const meta = list.items.find((c) => c.id === id);
    if (!meta) {
      throw new BeaconError({
        code: 'CREDENTIAL_NOT_FOUND',
        category: 'not_found',
        message: `Credential "${id}" was not found.`,
        fixHint: 'Refresh your credentials list.',
      });
    }
    const credType = deps.credentialRegistry.get(meta.type);
    const decrypted = await deps.secretStore.decryptForExecution(id);
    return credType.testConnection(decrypted, AbortSignal.timeout(10_000));
  });

  app.delete('/api/credentials/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const deleted = await deps.secretStore.deleteSecret(id);
    if (!deleted) {
      return reply.code(404).send({
        code: 'CREDENTIAL_NOT_FOUND',
        category: 'not_found',
        message: `Credential "${id}" was not found.`,
        fixHint: 'Refresh your credentials list.',
      });
    }
    await deps.auditLogRepository.append({
      id: randomUUID(),
      eventType: 'credential_deleted',
      actor: 'api',
      resourceId: id,
      details: {},
      timestamp: new Date().toISOString(),
    });
    return { deleted: true, id };
  });

  // Model Policies & Audit Log
  app.get('/api/policies/models', async () => deps.policyRepository.getPolicy());

  app.put('/api/policies/models', async (request) => {
    const parsed = UpdatePolicyBodySchema.parse(request.body);
    const policy = {
      version: parsed.version,
      defaultAction: parsed.defaultAction,
      rules: parsed.rules.map((r) => ({
        id: r.id,
        effect: r.effect,
        provider: r.provider,
        model: r.model,
        reason: r.reason,
        ...(r.workflowId ? { workflowId: r.workflowId } : {}),
      })),
    };
    await deps.policyRepository.savePolicy(policy);
    await deps.auditLogRepository.append({
      id: randomUUID(),
      eventType: 'policy_updated',
      actor: 'api',
      details: { ruleCount: policy.rules.length, defaultAction: policy.defaultAction },
      timestamp: new Date().toISOString(),
    });
    return policy;
  });

  app.post('/api/policies/models/simulate', async (request) => {
    const body = SimulatePolicyBodySchema.parse(request.body ?? {});
    const policy = (body.policy ?? (await deps.policyRepository.getPolicy())) as ModelPolicyConfig;
    const evaluation = evaluateModelPolicy(policy, {
      provider: body.provider,
      model: body.model,
      workflowId: body.workflowId || '*',
    });
    return {
      ...evaluation,
      usedDraft: body.policy !== undefined,
      evaluated: {
        provider: body.provider,
        model: body.model,
        workflowId: body.workflowId || '*',
        defaultAction: policy.defaultAction,
        ruleCount: policy.rules.length,
      },
    };
  });

  app.get('/api/audit-logs', async (request) => {
    const pagination = parsePagination(request.query as Record<string, unknown>);
    return deps.auditLogRepository.list(pagination);
  });

  // Administration: system health, MCP metadata, backup & restore
  app.get('/api/admin/system', async () => {
    const memory = process.memoryUsage();
    const [workflowPage, runPage, credentialPage, customNodes] = await Promise.all([
      deps.workflowRepository.list({ limit: 1, offset: 0 }),
      deps.runRepository.list({ limit: 1, offset: 0 }),
      deps.secretStore.listCredentials({ limit: 1, offset: 0 }),
      deps.customNodeRepository.list(),
    ]);
    const dbPath = deps.systemInfo?.dbPath;
    const mcpEntryPath = deps.systemInfo?.mcpEntryPath;
    const schedulerEnabled =
      deps.systemInfo?.schedulerEnabled ?? process.env['BREEFER_SCHEDULER_ENABLED'] !== 'false';

    return {
      status: 'ok',
      version: '0.1.0',
      timestamp: new Date().toISOString(),
      startedAt: deps.systemInfo?.startedAt ?? null,
      uptimeSeconds: Math.round(process.uptime()),
      runtime: {
        node: process.version,
        platform: process.platform,
        arch: process.arch,
        pid: process.pid,
      },
      memory: {
        rssBytes: memory.rss,
        heapUsedBytes: memory.heapUsed,
        heapTotalBytes: memory.heapTotal,
        externalBytes: memory.external,
      },
      host: {
        totalMemoryBytes: totalmem(),
        freeMemoryBytes: freemem(),
        loadAverage: loadavg(),
      },
      storage: {
        driver: 'sqlite',
        dbPath: dbPath ?? null,
        dbSizeBytes: safeFileSize(dbPath),
        policyPath: deps.systemInfo?.policyPath ?? null,
        policySizeBytes: safeFileSize(deps.systemInfo?.policyPath),
      },
      scheduler: {
        enabled: schedulerEnabled,
      },
      counts: {
        workflows: workflowPage.total,
        runs: runPage.total,
        credentials: credentialPage.total,
        customNodes: customNodes.length,
        nodes: deps.nodeRegistry.list().length,
        providers: deps.providerRegistry.list().length,
        templates: WORKFLOW_TEMPLATES.length,
      },
      mcp: {
        entryPath: mcpEntryPath ?? null,
        installed: mcpEntryPath ? existsSync(mcpEntryPath) : false,
      },
    };
  });

  app.get('/api/admin/mcp', async () => {
    const mcpEntryPath = deps.systemInfo?.mcpEntryPath ?? null;
    const apiUrl =
      process.env['BREEFER_API_URL'] ?? `http://localhost:${process.env['PORT'] ?? 4000}`;
    return {
      protocolVersion: MCP_PROTOCOL_VERSION,
      transport: 'stdio',
      entryPath: mcpEntryPath,
      installed: mcpEntryPath ? existsSync(mcpEntryPath) : false,
      command: 'node',
      apiUrl,
      toolCount: MCP_TOOLS.length,
      tools: MCP_TOOLS.map((tool) => ({ name: tool.name, description: tool.description })),
      resources: MCP_RESOURCES,
      resourceTemplates: MCP_RESOURCE_TEMPLATES,
    };
  });

  const listAllWorkflows = async (): Promise<WorkflowDefinition[]> => {
    const workflows: WorkflowDefinition[] = [];
    let offset = 0;
    const limit = 100;
    let total = Number.POSITIVE_INFINITY;
    while (offset < total) {
      const page = await deps.workflowRepository.list({ limit, offset });
      workflows.push(...page.items);
      total = page.total;
      if (page.items.length === 0) break;
      offset += limit;
    }
    return workflows;
  };

  app.get('/api/admin/backup', async (_request, reply) => {
    const workflows = await listAllWorkflows();
    const customNodes = await deps.customNodeRepository.list();
    const modelPolicy = await deps.policyRepository.getPolicy();
    const exportedAt = new Date().toISOString();
    const snapshot = {
      format: 'breefer.backup/v1' as const,
      exportedAt,
      workflows,
      customNodes,
      modelPolicy,
    };

    await deps.auditLogRepository.append({
      id: randomUUID(),
      eventType: 'backup_exported',
      actor: 'api',
      details: {
        workflowCount: workflows.length,
        customNodeCount: customNodes.length,
        policyRuleCount: modelPolicy.rules.length,
      },
      timestamp: exportedAt,
    });

    const fileStamp = exportedAt.replace(/[:.]/g, '-');
    return reply
      .header('Content-Type', 'application/json; charset=utf-8')
      .header('Content-Disposition', `attachment; filename="breefer-backup-${fileStamp}.json"`)
      .send(JSON.stringify(snapshot, null, 2));
  });

  app.post('/api/admin/restore', { bodyLimit: 10 * 1024 * 1024 }, async (request) => {
    const rawBody = request.body as Record<string, unknown> | null;
    const candidate =
      rawBody && typeof rawBody === 'object' && 'backup' in rawBody ? rawBody['backup'] : rawBody;
    const parsed = BackupSnapshotSchema.parse(candidate);
    const now = new Date().toISOString();
    const warnings: string[] = [];

    let restoredWorkflows = 0;
    for (const workflow of parsed.workflows) {
      const existing = await deps.workflowRepository.getById(workflow.id);
      await deps.workflowRepository.save(
        {
          id: workflow.id,
          name: workflow.name,
          description: workflow.description,
          version: existing?.version ?? 1,
          nodes: workflow.nodes as WorkflowDefinition['nodes'],
          edges: workflow.edges,
          settings: workflow.settings as WorkflowDefinition['settings'],
          createdAt: existing?.createdAt ?? now,
          updatedAt: now,
        },
        'Restored from backup',
      );
      restoredWorkflows += 1;
    }

    let restoredCustomNodes = 0;
    for (const rawSpec of parsed.customNodes) {
      const spec = rawSpec as unknown as CustomNodeSpec;
      const existing = await deps.customNodeRepository.getById(spec.id);
      try {
        const definition = buildCustomNodeDefinition({
          ...spec,
          createdAt: existing?.createdAt ?? now,
          updatedAt: now,
        });
        deps.nodeRegistry.replace(definition);
        await deps.customNodeRepository.save(spec, existing?.createdAt);
        restoredCustomNodes += 1;
      } catch (err) {
        warnings.push(
          `Skipped custom node "${spec.id}": ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }

    let restoredPolicy = false;
    if (parsed.modelPolicy) {
      const policy: ModelPolicyConfig = {
        version: parsed.modelPolicy.version,
        defaultAction: parsed.modelPolicy.defaultAction,
        rules: parsed.modelPolicy.rules.map((rule) => ({
          id: rule.id,
          effect: rule.effect,
          provider: rule.provider,
          model: rule.model,
          reason: rule.reason,
          ...(rule.workflowId ? { workflowId: rule.workflowId } : {}),
        })),
      };
      await deps.policyRepository.savePolicy(policy);
      restoredPolicy = true;
    }

    await deps.auditLogRepository.append({
      id: randomUUID(),
      eventType: 'backup_restored',
      actor: 'api',
      details: {
        workflowCount: restoredWorkflows,
        customNodeCount: restoredCustomNodes,
        policyRestored: restoredPolicy,
        warningCount: warnings.length,
      },
      timestamp: now,
    });

    return {
      restored: {
        workflows: restoredWorkflows,
        customNodes: restoredCustomNodes,
        policy: restoredPolicy,
      },
      warnings,
    };
  });

  // Optional single-process production hosting for the built web UI (Node + systemd)
  const webDistDir = deps.systemInfo?.webDistDir;
  if (webDistDir) {
    const webRoot = resolve(webDistDir);
    const indexFile = join(webRoot, 'index.html');
    if (existsSync(indexFile)) {
      const indexHtml = readFileSync(indexFile);
      const mimeTypes: Record<string, string> = {
        '.html': 'text/html; charset=utf-8',
        '.js': 'text/javascript; charset=utf-8',
        '.mjs': 'text/javascript; charset=utf-8',
        '.css': 'text/css; charset=utf-8',
        '.json': 'application/json; charset=utf-8',
        '.svg': 'image/svg+xml',
        '.png': 'image/png',
        '.jpg': 'image/jpeg',
        '.jpeg': 'image/jpeg',
        '.ico': 'image/x-icon',
        '.woff': 'font/woff',
        '.woff2': 'font/woff2',
        '.map': 'application/json; charset=utf-8',
      };
      const sendIndex = (reply: FastifyReply) =>
        reply.header('Cache-Control', 'no-cache').type('text/html; charset=utf-8').send(indexHtml);

      app.get('/', async (_request, reply) => sendIndex(reply));
      app.get('/*', async (request, reply) => {
        const rawPath = request.url.split('?')[0] ?? '/';
        if (rawPath === '/api' || rawPath.startsWith('/api/')) {
          return reply.code(404).send({
            code: 'ROUTE_NOT_FOUND',
            category: 'not_found',
            message: `API route "${rawPath}" was not found.`,
            fixHint: 'Check the HTTP method and path against the API documentation.',
          });
        }
        let decoded: string;
        try {
          decoded = decodeURIComponent(rawPath);
        } catch {
          return reply.code(400).send({ error: 'Malformed URL encoding' });
        }
        const candidate = resolve(webRoot, `.${decoded}`);
        if (candidate !== webRoot && !candidate.startsWith(`${webRoot}${sep}`)) {
          return reply.code(404).send({ error: 'Not found' });
        }
        if (existsSync(candidate) && statSync(candidate).isFile()) {
          const extension = extname(candidate).toLowerCase();
          const cacheControl = decoded.startsWith('/assets/')
            ? 'public, max-age=31536000, immutable'
            : 'no-cache';
          return reply
            .header('Cache-Control', cacheControl)
            .type(mimeTypes[extension] ?? 'application/octet-stream')
            .send(readFileSync(candidate));
        }
        if (!extname(decoded)) return sendIndex(reply);
        return reply.code(404).send({ error: 'Not found' });
      });
    }
  }

  return app;
}
