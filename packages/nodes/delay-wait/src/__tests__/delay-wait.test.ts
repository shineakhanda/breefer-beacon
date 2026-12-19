import { describe, expect, it } from 'vitest';
import { createLogger } from '@breefer/core';
import { ProviderRegistry } from '@breefer/sdk';
import { delayWaitNode } from '../index.js';

describe('@breefer/node-delay-wait', () => {
  it('waits requested ms and aborts cleanly on cancellation', async () => {
    const ok = await delayWaitNode.execute({
      runId: 'r1',
      workflowId: 'w1',
      nodeId: 'd1',
      correlationId: 'c1',
      input: { a: 1 },
      parameters: { delayMs: 20 },
      credentials: {},
      signal: new AbortController().signal,
      logger: createLogger({ service: 'test' }, { sink: () => {} }),
      reportProgress: () => {},
      emitStreamChunk: () => {},
      getProvider: () => new ProviderRegistry().get('none'),
      assertModelAllowed: async () => {},
      recordTokenUsage: () => {},
    });
    expect(ok.data['waitedMs']).toBe(20);

    const controller = new AbortController();
    const promise = delayWaitNode.execute({
      runId: 'r1',
      workflowId: 'w1',
      nodeId: 'd1',
      correlationId: 'c1',
      input: {},
      parameters: { delayMs: 5000 },
      credentials: {},
      signal: controller.signal,
      logger: createLogger({ service: 'test' }, { sink: () => {} }),
      reportProgress: () => {},
      emitStreamChunk: () => {},
      getProvider: () => new ProviderRegistry().get('none'),
      assertModelAllowed: async () => {},
      recordTokenUsage: () => {},
    });
    controller.abort();
    await expect(promise).rejects.toMatchObject({ category: 'cancelled' });
  });
});
