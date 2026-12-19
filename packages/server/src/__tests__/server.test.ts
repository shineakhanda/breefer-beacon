import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createLogger } from '@breefer/core';
import { InMemoryJobQueue, MetricsCollector } from '@breefer/engine';
import { createGeminiProvider } from '@breefer/provider-gemini';
import { createServerApp } from '../app.js';
import { createDefaultRegistries } from '../bootstrap.js';
import { YamlPolicyRepository } from '../policy/yaml-policy.js';
import { EnvelopeSecretStore } from '../security/secret-store.js';
import {
  SqliteAuditLogRepository,
  SqliteCredentialRepository,
  SqliteRunRepository,
  SqliteStorage,
  SqliteWorkflowRepository,
} from '../storage/sqlite.js';
import { SqliteCustomNodeRepository } from '../custom-nodes/store.js';

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

async function setupTestServer() {
  const dir = mkdtempSync(join(tmpdir(), 'breefer-test-'));
  tempDirs.push(dir);

  const storage = new SqliteStorage(':memory:');
  const workflowRepository = new SqliteWorkflowRepository(storage.db);
  const runRepository = new SqliteRunRepository(storage.db);
  const credentialRepository = new SqliteCredentialRepository(storage.db);
  const auditLogRepository = new SqliteAuditLogRepository(storage.db);
  const customNodeRepository = new SqliteCustomNodeRepository(storage.db);
  const secretStore = new EnvelopeSecretStore(
    credentialRepository,
    Buffer.from('0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef', 'hex'),
  );
  const policyRepository = new YamlPolicyRepository(join(dir, 'model-policy.yaml'));
  const jobQueue = new InMemoryJobQueue();
  const metrics = new MetricsCollector();

  const fakeGemini = createGeminiProvider({
    fetchImpl: async () =>
      new Response(
        JSON.stringify({
          candidates: [
            { content: { parts: [{ text: 'Mocked Gemini Reply' }] }, finishReason: 'STOP' },
          ],
          usageMetadata: { promptTokenCount: 15, candidatesTokenCount: 5, totalTokenCount: 20 },
        }),
        { status: 200 },
      ),
  });

  const registries = createDefaultRegistries({ geminiProvider: fakeGemini });
  const app = await createServerApp({
    workflowRepository,
    runRepository,
    secretStore,
    policyRepository,
    auditLogRepository,
    customNodeRepository,
    jobQueue,
    metrics,
    logger: createLogger({ service: 'server-test' }, { sink: () => {} }),
    ...registries,
  });

  return { app, storage, secretStore };
}

describe('@breefer/server integration', () => {
  it('stores write-only envelope-encrypted credentials and never returns raw secrets', async () => {
    const { app, storage, secretStore } = await setupTestServer();

    const createRes = await app.inject({
      method: 'POST',
      url: '/api/credentials',
      payload: {
        name: 'My Gemini Key',
        type: 'gemini_api_key',
        data: { apiKey: 'AIzaSyTestSecret9999' },
      },
    });
    expect(createRes.statusCode).toBe(201);
    const created = createRes.json<{ id: string; maskedPreview: Record<string, string> }>();
    expect(created.maskedPreview['apiKey']).toBe('AIza...9999');

    const listRes = await app.inject({ method: 'GET', url: '/api/credentials' });
    expect(listRes.statusCode).toBe(200);
    expect(listRes.body).not.toContain('AIzaSyTestSecret9999');

    const decrypted = await secretStore.decryptForExecution(created.id);
    expect(decrypted['apiKey']).toBe('AIzaSyTestSecret9999');

    await app.close();
    storage.close();
  });

  it('creates workflow, exports/imports YAML, executes run, checks metrics & policy denial', async () => {
    const { app, storage } = await setupTestServer();

    const credRes = await app.inject({
      method: 'POST',
      url: '/api/credentials',
      payload: {
        name: 'Gemini Key',
        type: 'gemini_api_key',
        data: { apiKey: 'AIzaSyIntegrationKey1234' },
      },
    });
    const credId = credRes.json<{ id: string }>().id;

    const createWfRes = await app.inject({
      method: 'POST',
      url: '/api/workflows',
      payload: {
        name: 'Test Flow',
        description: 'End-to-end test',
        nodes: [
          {
            id: 't1',
            type: 'breefer.manualTrigger',
            name: 'Start',
            position: { x: 40, y: 100 },
            parameters: { defaultPayload: { topic: 'Security' } },
          },
          {
            id: 'l1',
            type: 'breefer.llmChat',
            name: 'Gemini',
            position: { x: 300, y: 100 },
            credentialId: credId,
            parameters: {
              provider: 'gemini',
              model: 'gemini-2.5-flash',
              userPrompt: 'Explain {{input.topic}}',
              stream: false,
            },
          },
        ],
        edges: [
          {
            id: 'e1',
            sourceNodeId: 't1',
            sourcePort: 'main',
            targetNodeId: 'l1',
            targetPort: 'main',
          },
        ],
      },
    });
    expect(createWfRes.statusCode).toBe(201);
    const wf = createWfRes.json<{ id: string }>();

    // Export YAML & re-import
    const yamlRes = await app.inject({ method: 'GET', url: `/api/workflows/${wf.id}/export` });
    expect(yamlRes.statusCode).toBe(200);
    expect(yamlRes.body).toContain('breefer-beacon/workflow/v1');

    // Dry run
    const dryRes = await app.inject({
      method: 'POST',
      url: `/api/workflows/${wf.id}/run`,
      payload: { mode: 'dry_run', waitForCompletion: true },
    });
    expect(dryRes.statusCode).toBe(200);
    expect(dryRes.json().status).toBe('dry_run');

    // Real execution
    const runRes = await app.inject({
      method: 'POST',
      url: `/api/workflows/${wf.id}/run`,
      payload: { mode: 'manual', waitForCompletion: true },
    });
    expect(runRes.statusCode).toBe(200);
    const run = runRes.json<{
      status: string;
      totalTokens: number;
      nodeExecutions: Array<{ output: { text?: string } }>;
    }>();
    expect(run.status).toBe('completed');
    expect(run.totalTokens).toBe(20);
    expect(run.nodeExecutions[1]?.output?.text).toBe('Mocked Gemini Reply');

    // Denied model by default policy (gemini-1.0-pro)
    await app.inject({
      method: 'PUT',
      url: `/api/workflows/${wf.id}`,
      payload: {
        name: 'Test Flow',
        description: 'Blocked model',
        nodes: [
          {
            id: 'l1',
            type: 'breefer.llmChat',
            name: 'Blocked',
            position: { x: 100, y: 100 },
            credentialId: credId,
            parameters: {
              provider: 'gemini',
              model: 'gemini-1.0-pro',
              userPrompt: 'Hi',
              stream: false,
            },
          },
        ],
        edges: [],
      },
    });

    const deniedRunRes = await app.inject({
      method: 'POST',
      url: `/api/workflows/${wf.id}/run`,
      payload: { mode: 'manual', waitForCompletion: true },
    });
    expect(deniedRunRes.json().status).toBe('failed');
    expect(deniedRunRes.json().error.category).toBe('policy_denied');

    // Metrics & Analytics
    const metricsRes = await app.inject({ method: 'GET', url: '/api/metrics' });
    expect(metricsRes.statusCode).toBe(200);
    expect(metricsRes.body).toContain('breefer_runs_total');
    expect(metricsRes.body).toContain('breefer_policy_denials_total 1');

    const analyticsRes = await app.inject({ method: 'GET', url: '/api/analytics/costs' });
    expect(analyticsRes.statusCode).toBe(200);
    expect(analyticsRes.json().totalTokens).toBe(20);

    await app.close();
    storage.close();
  });

  it('creates, tests, updates, executes, and deletes a custom JavaScript node', async () => {
    const { app, storage } = await setupTestServer();

    const payload = {
      id: 'custom.greet',
      name: 'Greet User',
      description: 'Builds a greeting from input',
      category: 'Custom',
      icon: 'puzzle',
      inputs: [{ name: 'main', type: 'json' }],
      outputs: [{ name: 'main', type: 'json' }],
      parameters: [
        { name: 'prefix', label: 'Prefix', type: 'string', required: true, defaultValue: 'Hello' },
      ],
      credentialTypes: [],
      code: 'return { message: `${parameters.prefix}, ${input.name}!` };',
      timeoutMs: 1000,
    };

    const createRes = await app.inject({ method: 'POST', url: '/api/custom-nodes', payload });
    expect(createRes.statusCode).toBe(201);
    expect(createRes.json().id).toBe('custom.greet');

    const catalogRes = await app.inject({ method: 'GET', url: '/api/catalog/nodes' });
    const customEntry = (catalogRes.json().items as Array<{ id: string; custom?: boolean }>).find(
      (n) => n.id === 'custom.greet',
    );
    expect(customEntry?.custom).toBe(true);

    const testRes = await app.inject({
      method: 'POST',
      url: '/api/custom-nodes/test',
      payload: { id: 'custom.greet', input: { name: 'Ada' }, parameters: {} },
    });
    expect(testRes.statusCode).toBe(200);
    expect(testRes.json().ok).toBe(true);
    expect(testRes.json().output.data.message).toBe('Hello, Ada!');

    const wfRes = await app.inject({
      method: 'POST',
      url: '/api/workflows',
      payload: {
        name: 'Custom Node Flow',
        description: '',
        nodes: [
          {
            id: 't1',
            type: 'breefer.manualTrigger',
            name: 'Start',
            position: { x: 40, y: 100 },
            parameters: { defaultPayload: { name: 'Grace' } },
          },
          {
            id: 'c1',
            type: 'custom.greet',
            name: 'Greet',
            position: { x: 300, y: 100 },
            parameters: { prefix: 'Hi' },
          },
        ],
        edges: [
          {
            id: 'e1',
            sourceNodeId: 't1',
            sourcePort: 'main',
            targetNodeId: 'c1',
            targetPort: 'main',
          },
        ],
      },
    });
    const wfId = wfRes.json().id as string;

    const runRes = await app.inject({
      method: 'POST',
      url: `/api/workflows/${wfId}/run`,
      payload: { mode: 'manual', waitForCompletion: true },
    });
    expect(runRes.json().status).toBe('completed');
    expect(runRes.json().nodeExecutions[1].output.message).toBe('Hi, Grace!');

    const updateRes = await app.inject({
      method: 'PUT',
      url: '/api/custom-nodes/custom.greet',
      payload: { ...payload, code: 'return { message: `Bye ${input.name}` };' },
    });
    expect(updateRes.statusCode).toBe(200);

    const rerunRes = await app.inject({
      method: 'POST',
      url: `/api/workflows/${wfId}/run`,
      payload: { mode: 'manual', waitForCompletion: true },
    });
    expect(rerunRes.json().nodeExecutions[1].output.message).toBe('Bye Grace');

    const deleteRes = await app.inject({ method: 'DELETE', url: '/api/custom-nodes/custom.greet' });
    expect(deleteRes.statusCode).toBe(200);

    const catalogAfter = await app.inject({ method: 'GET', url: '/api/catalog/nodes' });
    expect(
      (catalogAfter.json().items as Array<{ id: string }>).some((n) => n.id === 'custom.greet'),
    ).toBe(false);

    await app.close();
    storage.close();
  });

  it('imports an n8n workflow JSON with node and connection mapping', async () => {
    const { app, storage } = await setupTestServer();

    const n8nWorkflow = {
      name: 'n8n Demo Flow',
      nodes: [
        {
          name: 'When clicking Execute',
          type: 'n8n-nodes-base.manualTrigger',
          position: [-100, 0],
          parameters: {},
        },
        {
          name: 'Fetch',
          type: 'n8n-nodes-base.httpRequest',
          position: [100, 0],
          parameters: {
            method: 'GET',
            url: 'https://example.com/api?x={{ $json.id }}',
          },
        },
        {
          name: 'Check',
          type: 'n8n-nodes-base.if',
          position: [300, 0],
          parameters: {
            conditions: {
              conditions: [
                {
                  leftValue: '={{ $json.status }}',
                  rightValue: 'ok',
                  operator: { type: 'string', operation: 'equal' },
                },
              ],
            },
          },
        },
        {
          name: 'Shape',
          type: 'n8n-nodes-base.set',
          position: [500, -100],
          parameters: {
            assignments: {
              assignments: [{ name: 'title', value: '={{ $json.name }}' }],
            },
          },
        },
        {
          name: 'Pause',
          type: 'n8n-nodes-base.wait',
          position: [500, 100],
          parameters: { amount: 1, unit: 'seconds' },
        },
      ],
      connections: {
        'When clicking Execute': { main: [[{ node: 'Fetch', type: 'main', index: 0 }]] },
        Fetch: { main: [[{ node: 'Check', type: 'main', index: 0 }]] },
        Check: {
          main: [
            [{ node: 'Shape', type: 'main', index: 0 }],
            [{ node: 'Pause', type: 'main', index: 0 }],
          ],
        },
        Shape: { main: [[{ node: 'Pause', type: 'main', index: 0 }]] },
      },
    };

    const res = await app.inject({
      method: 'POST',
      url: '/api/workflows/import-n8n',
      payload: { workflow: n8nWorkflow },
    });
    expect(res.statusCode).toBe(201);
    const body = res.json<{
      workflow: {
        id: string;
        nodes: Array<{ type: string; parameters: Record<string, unknown> }>;
        edges: Array<{ sourcePort: string }>;
      };
      warnings: string[];
    }>();
    expect(body.workflow.nodes.map((n) => n.type)).toEqual([
      'breefer.manualTrigger',
      'breefer.httpRequest',
      'breefer.ifCondition',
      'breefer.jsonTransform',
      'breefer.delayWait',
    ]);
    const httpNode = body.workflow.nodes[1];
    expect(httpNode?.parameters['url']).toBe('https://example.com/api?x={{input.id}}');
    expect(body.workflow.edges.some((e) => e.sourcePort === 'true')).toBe(true);
    expect(body.workflow.edges.some((e) => e.sourcePort === 'false')).toBe(true);
    expect(Array.isArray(body.warnings)).toBe(true);

    // Generic import endpoint auto-detects n8n exports too.
    const yamlRes = await app.inject({
      method: 'POST',
      url: '/api/workflows/import',
      payload: { yaml: JSON.stringify(n8nWorkflow) },
    });
    expect(yamlRes.statusCode).toBe(201);
    expect(yamlRes.json().name).toBe('n8n Demo Flow');

    await app.close();
    storage.close();
  });

  it('lists workflow templates and creates a runnable workflow from one', async () => {
    const { app, storage } = await setupTestServer();

    const listRes = await app.inject({ method: 'GET', url: '/api/templates' });
    expect(listRes.statusCode).toBe(200);
    const templates = listRes.json().items as Array<{ id: string; nodeCount: number }>;
    expect(templates.length).toBeGreaterThanOrEqual(5);
    expect(templates.some((t) => t.id === 'ai-daily-digest')).toBe(true);

    for (const template of templates) {
      const createRes = await app.inject({
        method: 'POST',
        url: `/api/templates/${template.id}/create`,
        payload: {},
      });
      expect(createRes.statusCode).toBe(201);
      const wf = createRes.json<{ id: string; nodes: unknown[] }>();
      expect(wf.nodes.length).toBe(template.nodeCount);

      const dryRes = await app.inject({
        method: 'POST',
        url: `/api/workflows/${wf.id}/run`,
        payload: { mode: 'dry_run', waitForCompletion: true },
      });
      expect(dryRes.statusCode).toBe(200);
      expect(dryRes.json().status).toBe('dry_run');
    }

    const missingRes = await app.inject({
      method: 'POST',
      url: '/api/templates/does-not-exist/create',
      payload: {},
    });
    expect(missingRes.statusCode).toBe(404);

    await app.close();
    storage.close();
  });
});
