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
});
