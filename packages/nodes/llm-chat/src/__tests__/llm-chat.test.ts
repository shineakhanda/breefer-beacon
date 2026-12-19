import { describe, expect, it } from 'vitest';
import { BeaconError, createLogger } from '@breefer/core';
import { ProviderRegistry, type LLMProviderAdapter, validateNodeParameters } from '@breefer/sdk';
import { llmChatNode } from '../index.js';

function makeFakeProvider(fail = false): LLMProviderAdapter {
  return {
    id: 'gemini',
    name: 'Gemini',
    credentialType: 'gemini_api_key',
    models: [
      {
        id: 'gemini-2.5-flash',
        displayName: 'Gemini 2.5 Flash',
        contextWindow: 1_000_000,
        maxOutputTokens: 8192,
        inputCostPer1MTokensUsd: 0.15,
        outputCostPer1MTokensUsd: 0.6,
        capabilities: {
          tools: true,
          vision: true,
          jsonMode: true,
          streaming: true,
          embeddings: false,
        },
      },
    ],
    async generate() {
      if (fail) {
        throw new BeaconError({
          code: 'RATE_LIMIT',
          category: 'rate_limit',
          message: 'Rate limited',
          fixHint: 'Wait and retry',
          retryable: true,
        });
      }
      return {
        text: 'Generated summary',
        model: 'gemini-2.5-flash',
        finishReason: 'STOP',
        usage: { inputTokens: 100, outputTokens: 50, totalTokens: 150 },
        latencyMs: 120,
      };
    },
    async *stream() {
      yield { delta: 'Hello ', done: false };
      yield {
        delta: 'world',
        done: true,
        finishReason: 'STOP',
        usage: { inputTokens: 10, outputTokens: 5, totalTokens: 15 },
      };
    },
    async embed() {
      return {
        embeddings: [],
        model: 'text-embedding-004',
        usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
      };
    },
    async countTokens(text) {
      return Math.ceil(text.length / 4);
    },
    async healthCheck() {
      return { ok: true, latencyMs: 10, message: 'ok' };
    },
  };
}

describe('@breefer/node-llm-chat', () => {
  it('streams tokens, interpolates prompt templates, and records cost', async () => {
    const registry = new ProviderRegistry();
    registry.register(makeFakeProvider());
    const chunks: string[] = [];
    let recordedTokens = 0;

    const params = validateNodeParameters('llm-1', llmChatNode.parameters, {
      provider: 'gemini',
      model: 'gemini-2.5-flash',
      userPrompt: 'Topic: {{input.topic}}',
      stream: true,
    });

    const res = await llmChatNode.execute({
      runId: 'r1',
      workflowId: 'w1',
      nodeId: 'llm-1',
      correlationId: 'c1',
      input: { topic: 'Observability' },
      parameters: params,
      credentials: { apiKey: 'test-key' },
      signal: new AbortController().signal,
      logger: createLogger({ service: 'test' }, { sink: () => {} }),
      reportProgress: () => {},
      emitStreamChunk: (d) => chunks.push(d),
      getProvider: (id) => registry.get(id),
      assertModelAllowed: async () => {},
      recordTokenUsage: (u) => {
        recordedTokens = u.totalTokens;
      },
    });

    expect(chunks).toEqual(['Hello ', 'world']);
    expect(res.data['text']).toBe('Hello world');
    expect(recordedTokens).toBe(15);
  });

  it('propagates retryable provider errors and enforces policy denial', async () => {
    const registry = new ProviderRegistry();
    registry.register(makeFakeProvider(true));

    const params = validateNodeParameters('llm-1', llmChatNode.parameters, {
      provider: 'gemini',
      model: 'gemini-2.5-flash',
      userPrompt: 'Hi',
      stream: false,
    });

    await expect(
      llmChatNode.execute({
        runId: 'r1',
        workflowId: 'w1',
        nodeId: 'llm-1',
        correlationId: 'c1',
        input: {},
        parameters: params,
        credentials: { apiKey: 'test-key' },
        signal: new AbortController().signal,
        logger: createLogger({ service: 'test' }, { sink: () => {} }),
        reportProgress: () => {},
        emitStreamChunk: () => {},
        getProvider: (id) => registry.get(id),
        assertModelAllowed: async () => {
          throw new BeaconError({
            code: 'POLICY_DENIED',
            category: 'policy_denied',
            message: 'Blocked',
            fixHint: 'Pick another model',
          });
        },
        recordTokenUsage: () => {},
      }),
    ).rejects.toMatchObject({ category: 'policy_denied' });

    await expect(
      llmChatNode.execute({
        runId: 'r1',
        workflowId: 'w1',
        nodeId: 'llm-1',
        correlationId: 'c1',
        input: {},
        parameters: params,
        credentials: { apiKey: 'test-key' },
        signal: new AbortController().signal,
        logger: createLogger({ service: 'test' }, { sink: () => {} }),
        reportProgress: () => {},
        emitStreamChunk: () => {},
        getProvider: (id) => registry.get(id),
        assertModelAllowed: async () => {},
        recordTokenUsage: () => {},
      }),
    ).rejects.toMatchObject({ category: 'rate_limit', retryable: true });
  });

  it('validates temperature bounds', () => {
    expect(() =>
      validateNodeParameters('llm-1', llmChatNode.parameters, {
        userPrompt: 'Hello',
        temperature: 5,
      }),
    ).toThrow(/<= 2/);
  });
});
