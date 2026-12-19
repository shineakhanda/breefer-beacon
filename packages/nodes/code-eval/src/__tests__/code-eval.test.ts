import { describe, expect, it } from 'vitest';
import { createLogger } from '@breefer/core';
import { ProviderRegistry } from '@breefer/sdk';
import { codeEvalNode } from '../index.js';

function makeCtx(parameters: Record<string, unknown>, input: Record<string, unknown>) {
  return {
    runId: 'r1',
    workflowId: 'w1',
    nodeId: 'code-1',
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

describe('@breefer/node-code-eval', () => {
  it('transforms input safely and blocks process/infinite loops', async () => {
    const ok = await codeEvalNode.execute(
      makeCtx({ code: 'return { sum: input.a + input.b };', timeoutMs: 200 }, { a: 4, b: 9 }),
    );
    expect(ok.data).toEqual({ sum: 13 });

    await expect(
      codeEvalNode.execute(makeCtx({ code: 'return process.env;', timeoutMs: 200 }, {})),
    ).rejects.toThrow(/process/i);

    await expect(
      codeEvalNode.execute(makeCtx({ code: 'while (true) {}', timeoutMs: 80 }, {})),
    ).rejects.toThrow(/timed out/i);
  });
});
