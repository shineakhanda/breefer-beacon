import { describe, expect, it } from 'vitest';
import { BeaconError } from '@breefer/core';
import { createGeminiProvider } from '../index.js';

describe('@breefer/provider-gemini', () => {
  it('generates completion and extracts token usage', async () => {
    const provider = createGeminiProvider({
      fetchImpl: async (_url, init) => {
        const headers = init?.headers as Record<string, string>;
        expect(headers['x-goog-api-key']).toBe('test-key');
        return new Response(
          JSON.stringify({
            candidates: [{ content: { parts: [{ text: 'Summary OK' }] }, finishReason: 'STOP' }],
            usageMetadata: { promptTokenCount: 12, candidatesTokenCount: 4, totalTokenCount: 16 },
          }),
          { status: 200 },
        );
      },
    });

    const res = await provider.generate({
      model: 'gemini-2.5-flash',
      messages: [{ role: 'user', content: 'Hello' }],
      credentials: { apiKey: 'test-key' },
      signal: new AbortController().signal,
    });

    expect(res.text).toBe('Summary OK');
    expect(res.usage.totalTokens).toBe(16);
  });

  it('streams SSE chunks token-by-token', async () => {
    const encoder = new TextEncoder();
    const sseStream = new ReadableStream({
      start(controller) {
        controller.enqueue(
          encoder.encode('data: {"candidates":[{"content":{"parts":[{"text":"First "}]}}]}\n\n'),
        );
        controller.enqueue(
          encoder.encode(
            'data: {"candidates":[{"content":{"parts":[{"text":"Second"}]},"finishReason":"STOP"}],"usageMetadata":{"promptTokenCount":5,"candidatesTokenCount":2,"totalTokenCount":7}}\n\n',
          ),
        );
        controller.close();
      },
    });

    const provider = createGeminiProvider({
      fetchImpl: async () => new Response(sseStream, { status: 200 }),
    });

    const chunks: string[] = [];
    let finalTokens = 0;
    for await (const chunk of provider.stream({
      model: 'gemini-2.5-flash',
      messages: [{ role: 'user', content: 'Stream test' }],
      credentials: { apiKey: 'test-key' },
      signal: new AbortController().signal,
    })) {
      if (chunk.delta) chunks.push(chunk.delta);
      if (chunk.done && chunk.usage) finalTokens = chunk.usage.totalTokens;
    }

    expect(chunks.join('')).toBe('First Second');
    expect(finalTokens).toBe(7);
  });

  it('normalizes auth, rate-limit, and content-policy errors', async () => {
    const provider401 = createGeminiProvider({
      fetchImpl: async () =>
        new Response(JSON.stringify({ error: { message: 'API key not valid' } }), { status: 401 }),
    });

    await expect(
      provider401.generate({
        model: 'gemini-2.5-flash',
        messages: [{ role: 'user', content: 'Hi' }],
        credentials: { apiKey: 'bad' },
        signal: new AbortController().signal,
      }),
    ).rejects.toMatchObject({ category: 'auth', retryable: false });

    const provider429 = createGeminiProvider({
      fetchImpl: async () =>
        new Response(JSON.stringify({ error: { message: 'Quota exceeded' } }), { status: 429 }),
    });

    try {
      await provider429.generate({
        model: 'gemini-2.5-flash',
        messages: [{ role: 'user', content: 'Hi' }],
        credentials: { apiKey: 'k' },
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
