import { describe, expect, it } from 'vitest';
import { BeaconError } from '@breefer/core';
import { createDeepSeekProvider } from '../index.js';

describe('@breefer/provider-deepseek', () => {
  it('generates completion from DeepSeek API', async () => {
    const provider = createDeepSeekProvider({
      fetchImpl: async (url, init) => {
        expect(url).toBe('https://api.deepseek.com/v1/chat/completions');
        const headers = init?.headers as Record<string, string>;
        expect(headers['Authorization']).toBe('Bearer sk-ds-test');
        return new Response(
          JSON.stringify({
            model: 'deepseek-chat',
            choices: [{ message: { content: 'DeepSeek reply' }, finish_reason: 'stop' }],
            usage: { prompt_tokens: 9, completion_tokens: 5, total_tokens: 14 },
          }),
          { status: 200 },
        );
      },
    });

    const res = await provider.generate({
      model: 'deepseek-chat',
      messages: [{ role: 'user', content: 'Hello' }],
      credentials: { apiKey: 'sk-ds-test' },
      signal: new AbortController().signal,
    });

    expect(res.text).toBe('DeepSeek reply');
    expect(res.usage.totalTokens).toBe(14);
  });

  it('normalizes 402 balance error cleanly', async () => {
    const provider = createDeepSeekProvider({
      fetchImpl: async () =>
        new Response(JSON.stringify({ error: { message: 'Insufficient Balance' } }), {
          status: 402,
        }),
    });

    try {
      await provider.generate({
        model: 'deepseek-chat',
        messages: [{ role: 'user', content: 'Hi' }],
        credentials: { apiKey: 'sk-ds-test' },
        signal: new AbortController().signal,
      });
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(BeaconError);
      expect((err as BeaconError).category).toBe('auth');
    }
  });
});
