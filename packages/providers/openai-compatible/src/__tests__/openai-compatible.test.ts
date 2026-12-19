import { describe, expect, it } from 'vitest';
import { BeaconError } from '@breefer/core';
import { createOpenAICompatibleProvider } from '../index.js';

describe('@breefer/provider-openai-compatible', () => {
  it('generates completion against a custom baseUrl without requiring an apiKey for local servers', async () => {
    const provider = createOpenAICompatibleProvider({
      fetchImpl: async (url, init) => {
        expect(url).toBe('http://localhost:11434/v1/chat/completions');
        const headers = init?.headers as Record<string, string>;
        expect(headers['Authorization']).toBeUndefined();
        return new Response(
          JSON.stringify({
            model: 'llama3.2',
            choices: [{ message: { content: 'Local reply' }, finish_reason: 'stop' }],
            usage: { prompt_tokens: 10, completion_tokens: 4, total_tokens: 14 },
          }),
          { status: 200 },
        );
      },
    });

    const res = await provider.generate({
      model: 'llama3.2',
      messages: [{ role: 'user', content: 'Ping' }],
      credentials: { baseUrl: 'http://localhost:11434/v1/' },
      signal: new AbortController().signal,
    });

    expect(res.text).toBe('Local reply');
    expect(res.usage.totalTokens).toBe(14);
  });

  it('streams SSE chunks and handles [DONE]', async () => {
    const encoder = new TextEncoder();
    const sse = new ReadableStream({
      start(controller) {
        controller.enqueue(
          encoder.encode('data: {"choices":[{"delta":{"content":"Chunk 1"}}]}\n\n'),
        );
        controller.enqueue(
          encoder.encode(
            'data: {"choices":[{"delta":{"content":"Chunk 2"},"finish_reason":"stop"}],"usage":{"prompt_tokens":3,"completion_tokens":2,"total_tokens":5}}\n\n',
          ),
        );
        controller.enqueue(encoder.encode('data: [DONE]\n\n'));
        controller.close();
      },
    });

    const provider = createOpenAICompatibleProvider({
      fetchImpl: async () => new Response(sse, { status: 200 }),
    });

    const out: string[] = [];
    for await (const c of provider.stream({
      model: 'gpt-4o-mini',
      messages: [{ role: 'user', content: 'Stream' }],
      credentials: { baseUrl: 'https://api.openai.com/v1', apiKey: 'sk-test' },
      signal: new AbortController().signal,
    })) {
      if (c.delta) out.push(c.delta);
    }

    expect(out.join('')).toBe('Chunk 1Chunk 2');
  });

  it('normalizes 401 auth errors into BeaconError', async () => {
    const provider = createOpenAICompatibleProvider({
      fetchImpl: async () =>
        new Response(
          JSON.stringify({ error: { message: 'Invalid API key', code: 'invalid_api_key' } }),
          {
            status: 401,
          },
        ),
    });

    try {
      await provider.generate({
        model: 'gpt-4o-mini',
        messages: [{ role: 'user', content: 'Hi' }],
        credentials: { baseUrl: 'https://api.openai.com/v1', apiKey: 'bad' },
        signal: new AbortController().signal,
      });
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(BeaconError);
      expect((err as BeaconError).category).toBe('auth');
    }
  });
});
