import { describe, expect, it } from 'vitest';
import { createLogger } from '@breefer/core';
import type {
  JobQueue,
  RunJobPayload,
  WorkflowDefinition,
  WorkflowRepository,
} from '@breefer/core';
import { NodeRegistry } from '@breefer/sdk';
import { scheduleTriggerNode } from '@breefer/node-schedule-trigger';
import { WorkflowScheduler } from '../scheduler.js';

function makeWorkflow(parameters: Record<string, unknown>): WorkflowDefinition {
  const now = new Date().toISOString();
  return {
    id: 'wf-schedule',
    name: 'Scheduled Flow',
    description: '',
    version: 1,
    nodes: [
      {
        id: 'schedule-1',
        type: 'breefer.scheduleTrigger',
        name: 'Schedule Trigger',
        position: { x: 0, y: 0 },
        parameters,
      },
    ],
    edges: [],
    settings: {},
    createdAt: now,
    updatedAt: now,
  };
}

function makeRepo(workflows: WorkflowDefinition[]): WorkflowRepository {
  return {
    list: async () => ({
      items: workflows,
      total: workflows.length,
      limit: 100,
      offset: 0,
    }),
    getById: async (id: string) => workflows.find((w) => w.id === id) ?? null,
    save: async (wf: WorkflowDefinition) => wf,
    delete: async () => true,
    listVersions: async () => ({ items: [], total: 0, limit: 25, offset: 0 }),
    getVersion: async () => null,
  };
}

function makeQueue(): { queue: JobQueue; enqueued: RunJobPayload[] } {
  const enqueued: RunJobPayload[] = [];
  const queue: JobQueue = {
    enqueueRun: async (payload) => {
      enqueued.push(payload);
    },
    subscribe: () => {},
    close: async () => {},
  };
  return { queue, enqueued };
}

describe('WorkflowScheduler', () => {
  it('enqueues runs only when the configured interval elapses', async () => {
    const nodeRegistry = new NodeRegistry();
    nodeRegistry.register(scheduleTriggerNode);
    const { queue, enqueued } = makeQueue();
    const workflows = [makeWorkflow({ intervalSeconds: 5, runOnStart: false })];
    let nowMs = 1_000_000;

    const scheduler = new WorkflowScheduler({
      workflowRepository: makeRepo(workflows),
      jobQueue: queue,
      nodeRegistry,
      logger: createLogger({ service: 'scheduler-test' }, { sink: () => {} }),
      now: () => nowMs,
      tickIntervalMs: 60_000,
    });

    expect(await scheduler.tick()).toBe(0);
    nowMs += 4_000;
    expect(await scheduler.tick()).toBe(0);
    nowMs += 1_000;
    expect(await scheduler.tick()).toBe(1);
    expect(enqueued[0]?.mode).toBe('schedule');
    expect(enqueued[0]?.workflowId).toBe('wf-schedule');

    expect(await scheduler.tick()).toBe(0);
    nowMs += 5_000;
    expect(await scheduler.tick()).toBe(1);
    expect(enqueued).toHaveLength(2);
  });

  it('fires immediately once when runOnStart is true', async () => {
    const nodeRegistry = new NodeRegistry();
    nodeRegistry.register(scheduleTriggerNode);
    const { queue } = makeQueue();
    const workflows = [makeWorkflow({ intervalSeconds: 60, runOnStart: true })];
    let nowMs = 5_000_000;

    const scheduler = new WorkflowScheduler({
      workflowRepository: makeRepo(workflows),
      jobQueue: queue,
      nodeRegistry,
      logger: createLogger({ service: 'scheduler-test' }, { sink: () => {} }),
      now: () => nowMs,
      tickIntervalMs: 60_000,
    });

    expect(await scheduler.tick()).toBe(1);
    expect(await scheduler.tick()).toBe(0);
    nowMs += 60_000;
    expect(await scheduler.tick()).toBe(1);
  });
});
