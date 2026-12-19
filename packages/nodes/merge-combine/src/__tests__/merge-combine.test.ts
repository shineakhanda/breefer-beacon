import { describe, expect, it } from 'vitest';
import { createLogger } from '@breefer/core';
import { ProviderRegistry } from '@breefer/sdk';
import { mergeCombineNode } from '../index.js';

describe('@breefer/node-merge-combine', () => {
  it('merges branch objects in shallow and keyed modes', async () => {
    const input = { n1: { a: 1 }, n2: { b: 2 } };
    const makeCtx = (mode: string) => ({
      runId: 'r1',
      workflowId: 'w1',
      nodeId: 'm1',
      correlationId: 'c1',
      input,
      parameters: { mode },
      credentials: {},
      signal: new AbortController().signal,
      logger: createLogger({ service: 'test' }, { sink: () => {} }),
      reportProgress: () => {},
      emitStreamChunk: () => {},
      getProvider: () => new ProviderRegistry().get('none'),
      assertModelAllowed: async () => {},
      recordTokenUsage: () => {},
    });

    expect((await mergeCombineNode.execute(makeCtx('shallow'))).data).toEqual({ a: 1, b: 2 });
    expect((await mergeCombineNode.execute(makeCtx('keyed'))).data).toEqual(input);
  });
});
