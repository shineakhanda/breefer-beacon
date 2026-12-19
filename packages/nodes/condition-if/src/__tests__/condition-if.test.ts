import { describe, expect, it } from 'vitest';
import { createLogger } from '@breefer/core';
import { ProviderRegistry } from '@breefer/sdk';
import { conditionIfNode } from '../index.js';

function makeCtx(parameters: Record<string, unknown>, input: Record<string, unknown>) {
  return {
    runId: 'r1',
    workflowId: 'w1',
    nodeId: 'if-1',
    correlationId: 'c1',
    input,
    parameters,
    credentials: {},
    signal: new AbortController().signal,
    logger: createLogger({ service: 'test' }, { sink: () => {} }),
    reportProgress: () => {},
    emitStreamChunk: () => {},
    getProvider: () => new ProviderRegistry().get('none'),
    assertModelAllowed: async () => {},
    recordTokenUsage: () => {},
  };
}

describe('@breefer/node-condition-if', () => {
  it('routes to true port when condition matches and false otherwise', async () => {
    const tRes = await conditionIfNode.execute(
      makeCtx(
        { leftValue: '{{input.priority}}', operator: 'equals', rightValue: 'high' },
        { priority: 'high' },
      ),
    );
    expect(tRes.port).toBe('true');

    const fRes = await conditionIfNode.execute(
      makeCtx({ leftValue: '{{input.score}}', operator: 'gt', rightValue: '90' }, { score: 40 }),
    );
    expect(fRes.port).toBe('false');
  });
});
