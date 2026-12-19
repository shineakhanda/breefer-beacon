import { randomUUID } from 'node:crypto';
import type { JobQueue, Logger, WorkflowRepository } from '@breefer/core';
import type { NodeRegistry } from '@breefer/sdk';

export const SCHEDULE_TRIGGER_NODE_TYPE = 'breefer.scheduleTrigger';

export interface WorkflowSchedulerOptions {
  workflowRepository: WorkflowRepository;
  jobQueue: JobQueue;
  nodeRegistry: NodeRegistry;
  logger: Logger;
  tickIntervalMs?: number;
  now?: () => number;
  maxWorkflows?: number;
}

/**
 * Polls saved workflows for Schedule Trigger nodes and enqueues runs when their
 * configured interval has elapsed. Intended for single-node self-hosted installs.
 */
export class WorkflowScheduler {
  private timer: ReturnType<typeof setInterval> | null = null;
  private readonly lastRun = new Map<string, number>();
  private ticking = false;
  private readonly tickIntervalMs: number;
  private readonly now: () => number;
  private readonly maxWorkflows: number;

  constructor(private readonly options: WorkflowSchedulerOptions) {
    this.tickIntervalMs = options.tickIntervalMs ?? 5_000;
    this.now = options.now ?? (() => Date.now());
    this.maxWorkflows = options.maxWorkflows ?? 1_000;
  }

  public start(): void {
    if (this.timer) return;
    void this.tick();
    this.timer = setInterval(() => {
      void this.tick();
    }, this.tickIntervalMs);
    this.timer.unref?.();
  }

  public stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  public async tick(): Promise<number> {
    if (this.ticking) return 0;
    this.ticking = true;
    let enqueued = 0;

    try {
      const nowMs = this.now();
      const pageSize = 100;
      let offset = 0;
      let total = Number.POSITIVE_INFINITY;

      while (offset < total && offset < this.maxWorkflows) {
        const page = await this.options.workflowRepository.list({ limit: pageSize, offset });
        total = page.total;

        for (const workflow of page.items) {
          for (const node of workflow.nodes) {
            if (node.type !== SCHEDULE_TRIGGER_NODE_TYPE) continue;
            if (!this.options.nodeRegistry.has(node.type)) continue;

            const intervalSeconds = Number(node.parameters['intervalSeconds'] ?? 300);
            if (!Number.isFinite(intervalSeconds) || intervalSeconds <= 0) continue;

            const intervalMs = Math.max(1_000, intervalSeconds * 1_000);
            const runOnStart = node.parameters['runOnStart'] === true;
            const key = `${workflow.id}:${node.id}`;

            if (!this.lastRun.has(key)) {
              this.lastRun.set(key, runOnStart ? nowMs - intervalMs : nowMs);
            }
            const previous = this.lastRun.get(key) ?? nowMs;

            if (nowMs - previous >= intervalMs) {
              this.lastRun.set(key, nowMs);
              const runId = randomUUID();
              await this.options.jobQueue.enqueueRun({
                runId,
                workflowId: workflow.id,
                correlationId: randomUUID(),
                mode: 'schedule',
                triggerPayload: {
                  scheduledAt: new Date(nowMs).toISOString(),
                  intervalSeconds,
                  nodeId: node.id,
                },
              });
              enqueued += 1;
              this.options.logger.info('Enqueued scheduled workflow run', {
                workflowId: workflow.id,
                nodeId: node.id,
                runId,
                intervalSeconds,
              });
            }
          }
        }

        if (page.items.length === 0) break;
        offset += pageSize;
      }
    } catch (err) {
      this.options.logger.error('Scheduler tick failed', {
        error: err instanceof Error ? err.message : String(err),
      });
    } finally {
      this.ticking = false;
    }

    return enqueued;
  }
}
