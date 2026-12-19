import { describe, expect, it } from 'vitest';
import { BeaconError } from '@breefer/core';
import type { NodeExecutionContext } from '@breefer/sdk';
import { scheduleTriggerNode } from '../index.js';

function makeContext(parameters: Record<string, unknown>, input: Record<string, unknown> = {}) {
  const ctx: NodeExecutionContext = {
    runId: 'run-1',
    workflowId: 'wf-1',
    nodeId: 'schedule-1',
    correlationId: 'corr-1',
    input,
    parameters,
    credentials: {},
    signal: new AbortController().signal,
    logger: {
      child: () => ctx.logger,
      debug: () => {},
      info: () => {},
      warn: () => {},
      error: () => {},
    },
    reportProgress: () => {},
    emitStreamChunk: () => {},
    getProvider: () => {
      throw new BeaconError({
        code: 'NO_PROVIDER',
        category: 'not_found',
        message: 'no provider',
        fixHint: 'none',
      });
    },
    assertModelAllowed: async () => {},
    recordTokenUsage: () => {},
  };
  return ctx;
}

describe('@breefer/node-schedule-trigger', () => {
  it('emits scheduling metadata on the main port', async () => {
    const result = await scheduleTriggerNode.execute(
      makeContext({ intervalSeconds: 60 }, { source: 'scheduler' }),
    );
    expect(result.port).toBe('main');
    expect(result.data['source']).toBe('scheduler');
    expect(result.data['intervalSeconds']).toBe(60);
    expect(typeof result.data['scheduledAt']).toBe('string');
    expect(result.data['correlationId']).toBe('corr-1');
  });
});
