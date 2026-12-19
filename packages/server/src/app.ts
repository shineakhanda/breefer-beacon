import { randomUUID } from 'node:crypto';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import Fastify, { type FastifyInstance } from 'fastify';
import YAML from 'yaml';
import { z } from 'zod';
import {
  BeaconError,
  type ExecutionStatus,
  type Logger,
  type WorkflowDefinition,
  type WorkflowRepository,
  type RunRepository,
  type SecretStore,
  type PolicyRepository,
  type AuditLogRepository,
  type JobQueue,
} from '@breefer/core';
import {
  evaluateModelPolicy,
  type ExecutionEvent,
  type MetricsCollector,
  WorkflowEngine,
} from '@breefer/engine';
import type { CredentialRegistry, NodeRegistry, ProviderRegistry } from '@breefer/sdk';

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

export interface ServerAppDeps {
  workflowRepository: WorkflowRepository;
  runRepository: RunRepository;
  secretStore: SecretStore;
  policyRepository: PolicyRepository;
  auditLogRepository: AuditLogRepository;
  nodeRegistry: NodeRegistry;
  providerRegistry: ProviderRegistry;
  credentialRegistry: CredentialRegistry;
  jobQueue: JobQueue;
  metrics: MetricsCollector;
  logger: Logger;
  corsOrigin?: string;
  maxNodesPerWorkflow?: number;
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
    if (origin && origin !== corsOrigin && origin !== 'null') {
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

  app.get('/api/audit-logs', async (request) => {
    const pagination = parsePagination(request.query as Record<string, unknown>);
    return deps.auditLogRepository.list(pagination);
  });

  return app;
}
