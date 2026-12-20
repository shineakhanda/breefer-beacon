import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLogger } from '@breefer/core';
import { InMemoryJobQueue, MetricsCollector } from '@breefer/engine';
import { createServerApp } from './app.js';
import { createDefaultRegistries } from './bootstrap.js';
import { buildCustomNodeDefinition } from './custom-nodes/definition.js';
import { SqliteCustomNodeRepository } from './custom-nodes/store.js';
import { YamlPolicyRepository } from './policy/yaml-policy.js';
import { WorkflowScheduler } from './scheduler.js';
import { EnvelopeSecretStore } from './security/secret-store.js';
import {
  SqliteAuditLogRepository,
  SqliteCredentialRepository,
  SqliteRunRepository,
  SqliteStorage,
  SqliteWorkflowRepository,
} from './storage/sqlite.js';

async function main() {
  const port = Number(process.env['PORT'] ?? 4000);
  const host = process.env['HOST'] ?? '0.0.0.0';
  const dbPath = resolve(process.env['BREEFER_SQLITE_PATH'] ?? './data/breefer.db');
  const policyPath = resolve(process.env['BREEFER_POLICY_FILE'] ?? './config/model-policy.yaml');
  const maxNodesPerWorkflow = Number(process.env['BREEFER_MAX_NODES_PER_WORKFLOW'] ?? 200);
  const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
  const webDistDir = resolve(
    process.env['BREEFER_WEB_DIST'] ?? resolve(repoRoot, 'packages/web/dist'),
  );
  const mcpEntryPath = resolve(repoRoot, 'packages/mcp/dist/index.js');
  const schedulerEnabled = process.env['BREEFER_SCHEDULER_ENABLED'] !== 'false';
  const startedAt = new Date().toISOString();

  const logger = createLogger({ service: 'breefer-server' });
  const storage = new SqliteStorage(dbPath);
  const workflowRepository = new SqliteWorkflowRepository(storage.db);
  const runRepository = new SqliteRunRepository(storage.db);
  const credentialRepository = new SqliteCredentialRepository(storage.db);
  const auditLogRepository = new SqliteAuditLogRepository(storage.db);
  const secretStore = new EnvelopeSecretStore(credentialRepository);
  const policyRepository = new YamlPolicyRepository(policyPath);
  const customNodeRepository = new SqliteCustomNodeRepository(storage.db);
  const jobQueue = new InMemoryJobQueue();
  const metrics = new MetricsCollector();
  const registries = createDefaultRegistries();

  for (const record of await customNodeRepository.list()) {
    try {
      registries.nodeRegistry.replace(buildCustomNodeDefinition(record));
      logger.info('Registered custom node', { nodeId: record.id });
    } catch (err) {
      logger.warn('Skipped invalid custom node during startup', {
        nodeId: record.id,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  const app = await createServerApp({
    workflowRepository,
    runRepository,
    secretStore,
    policyRepository,
    auditLogRepository,
    customNodeRepository,
    jobQueue,
    metrics,
    logger,
    maxNodesPerWorkflow,
    systemInfo: {
      dbPath,
      policyPath,
      webDistDir,
      mcpEntryPath,
      startedAt,
      schedulerEnabled,
    },
    ...registries,
  });

  // Seed one real runnable starter workflow on an empty database
  const existing = await workflowRepository.list({ limit: 1, offset: 0 });
  if (existing.total === 0) {
    const now = new Date().toISOString();
    await workflowRepository.save(
      {
        id: 'starter-topic-summarizer',
        name: 'Starter: Topic Summarizer',
        description: 'Manual Trigger -> Gemini 2.5 Flash summary with streaming output.',
        version: 1,
        settings: {},
        createdAt: now,
        updatedAt: now,
        nodes: [
          {
            id: 'trigger-1',
            type: 'breefer.manualTrigger',
            name: 'Manual Trigger',
            position: { x: 80, y: 140 },
            parameters: {
              defaultPayload: {
                topic: 'Key architectural trade-offs of self-hosted workflow automation.',
              },
            },
          },
          {
            id: 'llm-1',
            type: 'breefer.llmChat',
            name: 'Summarize with Gemini',
            position: { x: 400, y: 140 },
            parameters: {
              provider: 'gemini',
              model: 'gemini-2.5-flash',
              systemPrompt: 'Respond with three concise engineering bullet points.',
              userPrompt: 'Summarize the following topic:\n{{input.topic}}',
              temperature: 0.2,
              maxTokens: 512,
              stream: true,
              jsonMode: false,
            },
          },
        ],
        edges: [
          {
            id: 'edge-1',
            sourceNodeId: 'trigger-1',
            sourcePort: 'main',
            targetNodeId: 'llm-1',
            targetPort: 'main',
          },
        ],
      },
      'Initial starter workflow',
    );
  }

  await app.listen({ port, host });
  logger.info('Breefer Beacon server listening', { host, port, dbPath });

  const scheduler = new WorkflowScheduler({
    workflowRepository,
    jobQueue,
    nodeRegistry: registries.nodeRegistry,
    logger,
  });
  if (schedulerEnabled) {
    scheduler.start();
  }

  const shutdown = async () => {
    scheduler.stop();
    await app.close();
    await jobQueue.close();
    storage.close();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
