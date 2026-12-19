import { describe, expect, it } from 'vitest';
import { createLogger } from '@breefer/core';
import { ProviderRegistry } from '@breefer/sdk';
import { switchRouterNode } from '../index.js';

describe('@breefer/node-switch-router', () => {
  it('routes matching cases and falls back to default', async () => {
    const makeCtx = (type: string) => ({
      runId: 'r1',
      workflowId: 'w1',
      nodeId: 'sw-1',
      correlationId: 'c1',
      input: { type },
      parameters: {
        expression: '{{input.type}}',
        case1Value: 'alert',
        case2Value: 'report',
        case3Value: 'audit',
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

    expect((await switchRouterNode.execute(makeCtx('report'))).port).toBe('case2');
    expect((await switchRouterNode.execute(makeCtx('unknown'))).port).toBe('default');
  });
});
