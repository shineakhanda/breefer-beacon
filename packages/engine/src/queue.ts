import type { JobQueue, RunJobPayload } from '@breefer/core';

/**
 * In-process async job queue for single-node installs and test runs.
 * Production multi-worker deployments implement the same JobQueue interface backed by Redis + BullMQ.
 */
export class InMemoryJobQueue implements JobQueue {
  private handler: ((payload: RunJobPayload) => Promise<void>) | null = null;
  private readonly pending: RunJobPayload[] = [];
  private closed = false;

  public async enqueueRun(payload: RunJobPayload): Promise<void> {
    if (this.closed) {
      throw new Error('JobQueue is closed');
    }
    if (this.handler) {
      const h = this.handler;
      queueMicrotask(() => {
        void h(payload);
      });
    } else {
      this.pending.push(payload);
    }
  }

  public subscribe(handler: (payload: RunJobPayload) => Promise<void>): void {
    this.handler = handler;
    while (this.pending.length > 0) {
      const next = this.pending.shift();
      if (next) {
        queueMicrotask(() => {
          void handler(next);
        });
      }
    }
  }

  public async close(): Promise<void> {
    this.closed = true;
    this.handler = null;
    this.pending.length = 0;
  }
}
