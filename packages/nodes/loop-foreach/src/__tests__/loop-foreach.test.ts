import { describe, expect, it } from 'vitest';
import { createLogger } from '@breefer/core';
import { ProviderRegistry } from '@breefer/sdk';
import { loopForEachNode } from '../index.js';

describe('@breefer/node-loop-foreach', () => {
  it('maps array elements and enforces maxIterations guard', async () => {
    const makeCtx = (items: unknown[], maxIterations: number) => ({
      runId: 'r1',
      workflowId: 'w1',
      nodeId: 'l1',
      correlationId: 'c1',
      input: { items },
      parameters: { itemsPath: 'items', itemTemplate: '#{{index}}-{{item.name}}', maxIterations },
      credentials: {},
      signal: new AbortController().signal,
      logger: createLogger({ service: 'test' }, { sink: () => {} }),
      reportProgress: () => {},
      emitStreamChunk: () => {},
      getProvider: () => new ProviderRegistry().get('none'),
      assertModelAllowed: async () => {},
      recordTokenUsage: () => {},
    });

    const ok = await loopForEachNode.execute(makeCtx([{ name: 'a' }, { name: 'b' }], 10));
    expect(ok.data).toEqual({ count: 2, results: ['#0-a', '#1-b'] });

    await expect(
      loopForEachNode.execute(makeCtx([{ name: 'a' }, { name: 'b' }, { name: 'c' }], 2)),
    ).rejects.toThrow(/maxIterations/i);
  });
});
