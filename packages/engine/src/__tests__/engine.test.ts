import { describe, expect, it } from 'vitest';
import type {
  AuditLogEntry,
  AuditLogRepository,
  CredentialRecord,
  ExecutionRun,
  ModelPolicyConfig,
  PaginatedResult,
  PaginationParams,
  PolicyRepository,
  RunFilter,
  RunRepository,
  SecretStore,
  WorkflowDefinition,
} from '@breefer/core';
import { BeaconError, createLogger } from '@breefer/core';
import { NodeRegistry, ProviderRegistry, defineNode } from '@breefer/sdk';
import { MetricsCollector, WorkflowEngine } from '../index.js';

function createTestHarness() {
  const runs = new Map<string, ExecutionRun>();
  const auditLogs: AuditLogEntry[] = [];
  let policy: ModelPolicyConfig = {
    version: 1,
    defaultAction: 'allow',
    rules: [
      {
        id: 'deny-blocked-model',
        effect: 'deny',
        provider: 'gemini',
        model: 'gemini-blocked',
        reason: 'Blocked for compliance test',
      },
    ],
  };

  const runRepository: RunRepository = {
    async list(_f: RunFilter) {
      const items = Array.from(runs.values());
      return { items, total: items.length, limit: 50, offset: 0 };
    },
    async getById(id) {
      return runs.get(id) ?? null;
    },
    async save(run) {
      runs.set(run.id, structuredClone(run));
    },
  };

  const policyRepository: PolicyRepository = {
    async getPolicy() {
      return policy;
    },
    async savePolicy(next) {
      policy = next;
    },
  };

  const auditLogRepository: AuditLogRepository = {
    async append(entry) {
      auditLogs.push(entry);
    },
    async list(_p: PaginationParams): Promise<PaginatedResult<AuditLogEntry>> {
      return { items: auditLogs, total: auditLogs.length, limit: 50, offset: 0 };
    },
  };

  const secretStore: SecretStore = {
    async listCredentials(): Promise<PaginatedResult<CredentialRecord>> {
      return { items: [], total: 0, limit: 50, offset: 0 };
    },
    async saveSecret() {
      throw new Error('not used');
    },
    async decryptForExecution() {
      return { apiKey: 'raw-secret-key' };
    },
    async deleteSecret() {
      return true;
    },
  };

  const nodeRegistry = new NodeRegistry();
  const providerRegistry = new ProviderRegistry();
  const metrics = new MetricsCollector();
  const logger = createLogger({ service: 'engine-test' }, { sink: () => {} });

  return {
    engine: new WorkflowEngine({
      nodeRegistry,
      providerRegistry,
      secretStore,
      runRepository,
      policyRepository,
      auditLogRepository,
      logger,
      metrics,
    }),
    nodeRegistry,
    auditLogs,
    metrics,
  };
}

describe('@breefer/engine', () => {
  it('executes a DAG, propagates correlationId, and retries transient failures', async () => {
    const { engine, nodeRegistry } = createTestHarness();
    let attempts = 0;

    nodeRegistry.register(
      defineNode({
        id: 'test.trigger',
        name: 'Trigger',
        version: '1.0.0',
        category: 'Triggers',
        icon: 'play',
        description: 'Trigger',
        inputs: [],
        outputs: [{ name: 'main', type: 'json' }],
        parameters: [],
        credentials: [],
        examples: [{ name: 'ex', workflow: { nodes: [], edges: [] } }],
        async execute(ctx) {
          return { port: 'main', data: { correlation: ctx.correlationId, value: 10 } };
        },
      }),
    );

    nodeRegistry.register(
      defineNode({
        id: 'test.flaky',
        name: 'Flaky',
        version: '1.0.0',
        category: 'Utility',
        icon: 'zap',
        description: 'Flaky',
        inputs: [{ name: 'main', type: 'json' }],
        outputs: [{ name: 'main', type: 'json' }],
        parameters: [],
        credentials: [],
        examples: [{ name: 'ex', workflow: { nodes: [], edges: [] } }],
        async execute(ctx) {
          attempts += 1;
          if (attempts === 1) {
            throw new BeaconError({
              code: 'TEMP_FAIL',
              category: 'network',
              message: 'Temporary error',
              fixHint: 'Retry',
              retryable: true,
            });
          }
          return { port: 'main', data: { doubled: Number(ctx.input['value']) * 2 } };
        },
      }),
    );

    const wf: WorkflowDefinition = {
      id: 'wf-1',
      name: 'Retry Flow',
      description: '',
      version: 1,
      settings: {},
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      nodes: [
        { id: 'n1', type: 'test.trigger', name: 'Start', position: { x: 0, y: 0 }, parameters: {} },
        {
          id: 'n2',
          type: 'test.flaky',
          name: 'Double',
          position: { x: 200, y: 0 },
          parameters: {},
          retryPolicy: { maxAttempts: 2, initialDelayMs: 5, backoffFactor: 1, maxDelayMs: 10 },
        },
      ],
      edges: [
        {
          id: 'e1',
          sourceNodeId: 'n1',
          sourcePort: 'main',
          targetNodeId: 'n2',
          targetPort: 'main',
        },
      ],
    };

    const run = await engine.execute(wf, { correlationId: 'corr-xyz' });
    expect(run.status).toBe('completed');
    expect(run.correlationId).toBe('corr-xyz');
    expect(attempts).toBe(2);
    const last = run.nodeExecutions.at(-1);
    expect(last?.output).toEqual({ doubled: 20 });
  });

  it('supports deterministic dry_run without side effects and enforces model policy', async () => {
    const { engine, nodeRegistry, auditLogs } = createTestHarness();
    let executed = false;

    nodeRegistry.register(
      defineNode({
        id: 'test.llm',
        name: 'LLM',
        version: '1.0.0',
        category: 'LLM',
        icon: 'cpu',
        description: 'LLM',
        inputs: [],
        outputs: [{ name: 'main', type: 'json' }],
        parameters: [
          { name: 'provider', label: 'Provider', type: 'string', required: true },
          { name: 'model', label: 'Model', type: 'string', required: true },
        ],
        credentials: [],
        examples: [{ name: 'ex', workflow: { nodes: [], edges: [] } }],
        async execute() {
          executed = true;
          return { port: 'main', data: {} };
        },
      }),
    );

    const allowedWf: WorkflowDefinition = {
      id: 'wf-dry',
      name: 'Dry Run',
      description: '',
      version: 1,
      settings: {},
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      nodes: [
        {
          id: 'n1',
          type: 'test.llm',
          name: 'LLM',
          position: { x: 0, y: 0 },
          parameters: { provider: 'gemini', model: 'gemini-2.5-flash' },
        },
      ],
      edges: [],
    };

    const dryRun = await engine.execute(allowedWf, { mode: 'dry_run' });
    expect(dryRun.status).toBe('dry_run');
    expect(executed).toBe(false);

    const deniedWf: WorkflowDefinition = {
      ...allowedWf,
      nodes: [
        {
          id: 'n1',
          type: 'test.llm',
          name: 'LLM',
          position: { x: 0, y: 0 },
          parameters: { provider: 'gemini', model: 'gemini-blocked' },
        },
      ],
    };

    const deniedRun = await engine.execute(deniedWf);
    expect(deniedRun.status).toBe('failed');
    expect(deniedRun.error?.category).toBe('policy_denied');
    expect(auditLogs.some((a) => a.eventType === 'policy_denied')).toBe(true);
  });

  it('replays from a downstream node reusing prior upstream outputs', async () => {
    const { engine, nodeRegistry } = createTestHarness();
    let n1Calls = 0;
    let n2Calls = 0;

    nodeRegistry.register(
      defineNode({
        id: 'test.step1',
        name: 'Step 1',
        version: '1.0.0',
        category: 'Triggers',
        icon: 'play',
        description: 'Step 1',
        inputs: [],
        outputs: [{ name: 'main', type: 'json' }],
        parameters: [],
        credentials: [],
        examples: [{ name: 'ex', workflow: { nodes: [], edges: [] } }],
        async execute() {
          n1Calls += 1;
          return { port: 'main', data: { seed: 42 } };
        },
      }),
    );

    nodeRegistry.register(
      defineNode({
        id: 'test.step2',
        name: 'Step 2',
        version: '1.0.0',
        category: 'Utility',
        icon: 'box',
        description: 'Step 2',
        inputs: [{ name: 'main', type: 'json' }],
        outputs: [{ name: 'main', type: 'json' }],
        parameters: [],
        credentials: [],
        examples: [{ name: 'ex', workflow: { nodes: [], edges: [] } }],
        async execute(ctx) {
          n2Calls += 1;
          return { port: 'main', data: { result: Number(ctx.input['seed']) + n2Calls } };
        },
      }),
    );

    const wf: WorkflowDefinition = {
      id: 'wf-replay',
      name: 'Replay Flow',
      description: '',
      version: 1,
      settings: {},
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      nodes: [
        { id: 'n1', type: 'test.step1', name: 'S1', position: { x: 0, y: 0 }, parameters: {} },
        { id: 'n2', type: 'test.step2', name: 'S2', position: { x: 200, y: 0 }, parameters: {} },
      ],
      edges: [
        {
          id: 'e1',
          sourceNodeId: 'n1',
          sourcePort: 'main',
          targetNodeId: 'n2',
          targetPort: 'main',
        },
      ],
    };

    const first = await engine.execute(wf);
    expect(first.status).toBe('completed');
    expect(n1Calls).toBe(1);
    expect(n2Calls).toBe(1);

    const replay = await engine.execute(wf, {
      mode: 'replay',
      replayFromRunId: first.id,
      replayFromNodeId: 'n2',
    });
    expect(replay.status).toBe('completed');
    expect(n1Calls).toBe(1); // Step 1 was NOT re-executed
    expect(n2Calls).toBe(2);
    expect(replay.nodeExecutions.find((n) => n.nodeId === 'n2')?.output).toEqual({ result: 44 });
  });
});
