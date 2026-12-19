import { describe, expect, it } from 'vitest';
import { createLogger } from '@breefer/core';
import { ProviderRegistry } from '@breefer/sdk';
import { jsonTransformNode } from '../index.js';

describe('@breefer/node-json-transform', () => {
  it('maps nested JSON templates from input payload', async () => {
    const res = await jsonTransformNode.execute({
      runId: 'r1',
      workflowId: 'w1',
      nodeId: 'tx-1',
      correlationId: 'c1',
      input: { user: { name: 'Ada' }, count: 3 },
      parameters: {
        template: { greeting: 'Hello {{input.user.name}}', meta: { count: '{{input.count}}' } },
      },
      credentials: {},
      signal: new AbortController().signal,
      logger: createLogger({ service: 'test' }, { sink: () => {} }),
      reportProgress: () => {},
      emitStreamChunk: () => {},
      getProvider: () => new ProviderRegistry().get('none'),
      assertModelAllowed: async () => {},
      recordTokenUsage: () => {},
    });
    expect(res.data).toEqual({ greeting: 'Hello Ada', meta: { count: '3' } });
  });
});
