import { describe, expect, it } from 'vitest';
import { BeaconError } from '@breefer/core';
import { createOpenRouterProvider } from '../index.js';

describe('@breefer/provider-openrouter', () => {
  it('sends OpenRouter attribution headers and parses completion', async () => {
    const provider = createOpenRouterProvider({
      fetchImpl: async (url, init) => {
        expect(url).toBe('https://openrouter.ai/api/v1/chat/completions');
        const headers = init?.headers as Record<string, string>;
        expect(headers['Authorization']).toBe('Bearer sk-or-test');
        expect(headers['X-Title']).toBe('Breefer Beacon');
        return new Response(
          JSON.stringify({
            model: 'openai/gpt-4o-mini',
            choices: [{ message: { content: 'Routed response' }, finish_reason: 'stop' }],
            usage: { prompt_tokens: 8, completion_tokens: 3, total_tokens: 11 },
          }),
          { status: 200 },
        );
      },
    });

    const res = await provider.generate({
      model: 'openai/gpt-4o-mini',
      messages: [{ role: 'user', content: 'Hello' }],
      credentials: { apiKey: 'sk-or-test' },
      signal: new AbortController().signal,
    });

    expect(res.text).toBe('Routed response');
    expect(res.usage.totalTokens).toBe(11);
  });

  it('maps 402 insufficient credits and 429 rate limit errors properly', async () => {
    const p402 = createOpenRouterProvider({
      fetchImpl: async () =>
        new Response(JSON.stringify({ error: { message: 'Insufficient credits' } }), {
          status: 402,
        }),
    });

    await expect(
      p402.generate({
        model: 'openai/gpt-4o-mini',
        messages: [{ role: 'user', content: 'Hi' }],
        credentials: { apiKey: 'sk-or' },
        signal: new AbortController().signal,
      }),
    ).rejects.toMatchObject({ category: 'auth', retryable: false });

    const p429 = createOpenRouterProvider({
      fetchImpl: async () =>
        new Response(JSON.stringify({ error: { message: 'Rate limit exceeded' } }), {
          status: 429,
        }),
    });

    try {
      await p429.generate({
        model: 'openai/gpt-4o-mini',
        messages: [{ role: 'user', content: 'Hi' }],
        credentials: { apiKey: 'sk-or' },
        signal: new AbortController().signal,
      });
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(BeaconError);
      expect((err as BeaconError).category).toBe('rate_limit');
      expect((err as BeaconError).retryable).toBe(true);
    }
  });
});
