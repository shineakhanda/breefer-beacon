import { describe, expect, it } from 'vitest';
import { createLogger } from '@breefer/core';
import { ProviderRegistry, validateNodeParameters } from '@breefer/sdk';
import { manualTriggerNode } from '../index.js';

describe('@breefer/node-manual-trigger', () => {
  it('merges defaultPayload with runtime input and includes correlationId', async () => {
    const params = validateNodeParameters('t1', manualTriggerNode.parameters, {
      defaultPayload: '{"a":1,"b":2}',
    });
    const res = await manualTriggerNode.execute({
      runId: 'run-1',
      workflowId: 'wf-1',
      nodeId: 't1',
      correlationId: 'corr-1',
      input: { b: 99 },
      parameters: params,
      credentials: {},
      signal: new AbortController().signal,
      logger: createLogger({ service: 'test' }, { sink: () => {} }),
      reportProgress: () => {},
      emitStreamChunk: () => {},
      getProvider: () => new ProviderRegistry().get('none'),
      assertModelAllowed: async () => {},
      recordTokenUsage: () => {},
    });
    expect(res.port).toBe('main');
    expect(res.data['a']).toBe(1);
    expect(res.data['b']).toBe(99);
    expect(res.data['correlationId']).toBe('corr-1');
  });

  it('rejects malformed JSON in validation path', () => {
    expect(() =>
      validateNodeParameters('t1', manualTriggerNode.parameters, {
        defaultPayload: '{not valid json',
      }),
    ).toThrow(/invalid JSON/i);
  });
});
