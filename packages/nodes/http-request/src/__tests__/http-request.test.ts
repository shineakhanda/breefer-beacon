import { describe, expect, it } from 'vitest';
import { BeaconError, createLogger } from '@breefer/core';
import { ProviderRegistry, validateNodeParameters } from '@breefer/sdk';
import { createHttpRequestNode } from '../index.js';

function makeContext(parameters: Record<string, unknown>, input: Record<string, unknown> = {}) {
  return {
    runId: 'run-1',
    workflowId: 'wf-1',
    nodeId: 'http-1',
    correlationId: 'corr-1',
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

describe('@breefer/node-http-request', () => {
  it('executes a successful GET request and parses JSON', async () => {
    const node = createHttpRequestNode({
      ssrfOptions: { dnsLookup: async () => [{ address: '93.184.216.34' }] },
      fetchImpl: async () =>
        new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
    });
    const params = validateNodeParameters('http-1', node.parameters, {
      method: 'GET',
      url: 'https://example.com/items/{{input.id}}',
    });
    const res = await node.execute(makeContext(params, { id: '42' }));
    expect(res.data['status']).toBe(200);
    expect(res.data['data']).toEqual({ ok: true });
  });

  it('blocks private IP and localhost requests via SSRF protection', async () => {
    const node = createHttpRequestNode({
      fetchImpl: async () => new Response('should not reach'),
    });
    const params = validateNodeParameters('http-1', node.parameters, {
      method: 'GET',
      url: 'http://127.0.0.1:8080/admin',
    });
    await expect(node.execute(makeContext(params))).rejects.toMatchObject({
      category: 'policy_denied',
    });
  });

  it('marks 5xx errors as retryable and 4xx errors as non-retryable', async () => {
    const node503 = createHttpRequestNode({
      ssrfOptions: { dnsLookup: async () => [{ address: '93.184.216.34' }] },
      fetchImpl: async () => new Response('down', { status: 503 }),
    });
    const params = validateNodeParameters('http-1', node503.parameters, {
      method: 'GET',
      url: 'https://example.com/api',
    });

    try {
      await node503.execute(makeContext(params));
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(BeaconError);
      expect((err as BeaconError).retryable).toBe(true);
    }

    const node400 = createHttpRequestNode({
      ssrfOptions: { dnsLookup: async () => [{ address: '93.184.216.34' }] },
      fetchImpl: async () => new Response('bad request', { status: 400 }),
    });
    try {
      await node400.execute(makeContext(params));
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(BeaconError);
      expect((err as BeaconError).retryable).toBe(false);
    }
  });

  it('validates timeout bounds', () => {
    const node = createHttpRequestNode();
    expect(() =>
      validateNodeParameters('http-1', node.parameters, {
        method: 'GET',
        url: 'https://example.com',
        timeoutMs: 10,
      }),
    ).toThrow(/>= 100/);
  });
});
