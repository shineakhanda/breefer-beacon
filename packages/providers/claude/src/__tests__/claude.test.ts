import { describe, expect, it } from 'vitest';
import { BeaconError } from '@breefer/core';
import { createClaudeProvider } from '../index.js';

describe('@breefer/provider-claude', () => {
  it('sends x-api-key and anthropic-version headers and extracts usage', async () => {
    const provider = createClaudeProvider({
      fetchImpl: async (url, init) => {
        expect(url).toBe('https://api.anthropic.com/v1/messages');
        const headers = init?.headers as Record<string, string>;
        expect(headers['x-api-key']).toBe('sk-ant-test');
        expect(headers['anthropic-version']).toBe('2023-06-01');
        return new Response(
          JSON.stringify({
            model: 'claude-sonnet-4-20250514',
            content: [{ type: 'text', text: 'Claude reply' }],
            stop_reason: 'end_turn',
            usage: { input_tokens: 12, output_tokens: 6 },
          }),
          { status: 200 },
        );
      },
    });

    const res = await provider.generate({
      model: 'claude-sonnet-4-20250514',
      messages: [
        { role: 'system', content: 'Be brief.' },
        { role: 'user', content: 'Hi' },
      ],
      credentials: { apiKey: 'sk-ant-test' },
      signal: new AbortController().signal,
    });

    expect(res.text).toBe('Claude reply');
    expect(res.usage.totalTokens).toBe(18);
  });

  it('streams Anthropic SSE events', async () => {
    const encoder = new TextEncoder();
    const sse = new ReadableStream({
      start(controller) {
        controller.enqueue(
          encoder.encode(
            'data: {"type":"message_start","message":{"usage":{"input_tokens":5}}}\n\n',
          ),
        );
        controller.enqueue(
          encoder.encode(
            'data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"Hello "}}\n\n',
          ),
        );
        controller.enqueue(
          encoder.encode(
            'data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"Claude"}}\n\n',
          ),
        );
        controller.enqueue(
          encoder.encode(
            'data: {"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"output_tokens":2}}\n\n',
          ),
        );
        controller.close();
      },
    });

    const provider = createClaudeProvider({
      fetchImpl: async () => new Response(sse, { status: 200 }),
    });

    const parts: string[] = [];
    let totalTokens = 0;
    for await (const chunk of provider.stream({
      model: 'claude-sonnet-4-20250514',
      messages: [{ role: 'user', content: 'Stream' }],
      credentials: { apiKey: 'sk-ant-test' },
      signal: new AbortController().signal,
    })) {
      if (chunk.delta) parts.push(chunk.delta);
      if (chunk.done && chunk.usage) totalTokens = chunk.usage.totalTokens;
    }

    expect(parts.join('')).toBe('Hello Claude');
    expect(totalTokens).toBe(7);
  });

  it('normalizes 529 overload errors as retryable rate_limit', async () => {
    const provider = createClaudeProvider({
      fetchImpl: async () =>
        new Response(
          JSON.stringify({ error: { type: 'overloaded_error', message: 'Overloaded' } }),
          {
            status: 529,
          },
        ),
    });

    try {
      await provider.generate({
        model: 'claude-sonnet-4-20250514',
        messages: [{ role: 'user', content: 'Hi' }],
        credentials: { apiKey: 'sk-ant-test' },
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
