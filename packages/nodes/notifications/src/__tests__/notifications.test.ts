import { describe, expect, it, vi } from 'vitest';
import { createLogger } from '@breefer/core';
import type { NodeDefinition } from '@breefer/sdk';
import {
  createDiscordWebhookNode,
  createNtfyPublishNode,
  createSlackMessageNode,
  createTelegramSendNode,
  slackWebhookCredentialType,
  telegramBotCredentialType,
} from '../index.js';

async function run(
  node: NodeDefinition,
  input: Record<string, unknown>,
  parameters: Record<string, unknown>,
  credentials: Record<string, string>,
) {
  return node.execute({
    runId: 'run-1',
    workflowId: 'wf-1',
    nodeId: 'node-1',
    correlationId: 'corr-1',
    input,
    parameters,
    credentials,
    signal: new AbortController().signal,
    logger: createLogger({ service: 'test' }, { sink: () => {} }),
    reportProgress: () => {},
    emitStreamChunk: () => {},
    getProvider: () => {
      throw new Error('no providers in unit test');
    },
    assertModelAllowed: async () => {},
    recordTokenUsage: () => {},
  });
}

const jsonResponse = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });

type FetchInput = Parameters<typeof fetch>[0];
type FetchInit = Parameters<typeof fetch>[1];

function createFetchMock(handler: (input: FetchInput, init?: FetchInit) => Promise<Response>) {
  return vi.fn((input: FetchInput, init?: FetchInit) => handler(input, init));
}

function fetchUrl(input: FetchInput): string {
  if (typeof input === 'string') return input;
  if (input instanceof URL) return input.href;
  return input.url;
}

function requestBody(call: [FetchInput, FetchInit?] | undefined): Record<string, unknown> {
  const body = call?.[1]?.body;
  if (typeof body !== 'string') throw new Error('Expected a JSON string request body');
  return JSON.parse(body) as Record<string, unknown>;
}

describe('@breefer/node-notifications', () => {
  it('posts templated Slack messages with blocks and rejects missing credentials', async () => {
    const fetchImpl = createFetchMock(async () => new Response('ok', { status: 200 }));
    const node = createSlackMessageNode({
      fetchImpl,
      ssrfOptions: { allowlist: ['hooks.slack.com'] },
    });
    const result = await run(
      node,
      { message: 'Build failed' },
      {
        text: 'Alert: {{input.message}}',
        blocks: [{ type: 'section', text: { type: 'mrkdwn', text: 'Details' } }],
      },
      { webhookUrl: 'https://hooks.slack.com/services/T/B/X' },
    );
    expect(result.data['delivered']).toBe(true);
    expect(result.data['service']).toBe('slack');
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const body = requestBody(fetchImpl.mock.calls[0]);
    expect(body['text']).toBe('Alert: Build failed');
    expect(body['blocks']).toHaveLength(1);

    await expect(run(node, {}, { text: 'x', blocks: [] }, {})).rejects.toThrow(/Missing/);
  });

  it('posts Discord webhooks and validates credential URL format', async () => {
    const fetchImpl = createFetchMock(async () => new Response(null, { status: 204 }));
    const node = createDiscordWebhookNode({
      fetchImpl,
      ssrfOptions: { allowlist: ['discord.com'] },
    });
    const result = await run(
      node,
      { message: 'Deploy done' },
      { content: '{{input.message}}', username: 'Breefer' },
      { webhookUrl: 'https://discord.com/api/webhooks/123/abc' },
    );
    expect(result.data['delivered']).toBe(true);
    const body = requestBody(fetchImpl.mock.calls[0]);
    expect(body).toMatchObject({ content: 'Deploy done', username: 'Breefer' });

    expect(
      (
        await slackWebhookCredentialType.testConnection(
          { webhookUrl: 'http://bad' },
          new AbortController().signal,
        )
      ).ok,
    ).toBe(false);
  });

  it('sends Telegram messages using credential chat fallback and maps API errors safely', async () => {
    const fetchImpl = createFetchMock(async (input) => {
      expect(fetchUrl(input)).toContain('sendMessage');
      return jsonResponse({ ok: true, result: { message_id: 77 } });
    });
    const node = createTelegramSendNode({ fetchImpl });
    const result = await run(
      node,
      { message: 'Ping' },
      { text: 'Telegram: {{input.message}}' },
      { botToken: '123:secret', defaultChatId: '-100999' },
    );
    expect(result.data['messageId']).toBe(77);
    const body = requestBody(fetchImpl.mock.calls[0]);
    expect(body['chat_id']).toBe('-100999');
    expect(body['text']).toBe('Telegram: Ping');

    const failing = createTelegramSendNode({
      fetchImpl: createFetchMock(async () =>
        jsonResponse({ ok: false, description: 'Bad Request: chat not found' }, 400),
      ),
    });
    await expect(
      run(failing, {}, { text: 'x' }, { botToken: '123:secret', defaultChatId: '-1' }),
    ).rejects.toThrow(/chat not found/);

    expect(
      (await telegramBotCredentialType.testConnection({}, new AbortController().signal)).ok,
    ).toBe(false);
  });

  it('publishes ntfy JSON notifications with bearer auth and validates topic', async () => {
    const fetchImpl = createFetchMock(async () => jsonResponse({ id: 'abc' }));
    const node = createNtfyPublishNode({
      fetchImpl,
      ssrfOptions: { allowlist: ['ntfy.sh'] },
    });
    const result = await run(
      node,
      { message: 'Disk almost full' },
      {
        topic: 'ops-alerts',
        message: 'Alert: {{input.message}}',
        priority: '5',
        tags: 'warning,disk',
      },
      { token: 'ntfy-token' },
    );
    expect(result.data['delivered']).toBe(true);
    const init = fetchImpl.mock.calls[0]?.[1];
    expect((init?.headers as Record<string, string> | undefined)?.['Authorization']).toBe(
      'Bearer ntfy-token',
    );
    const body = requestBody(fetchImpl.mock.calls[0]);
    expect(body).toMatchObject({
      topic: 'ops-alerts',
      message: 'Alert: Disk almost full',
      priority: 5,
    });
    expect(body['tags']).toEqual(['warning', 'disk']);

    await expect(run(node, {}, { topic: 'bad topic', message: 'x' }, {})).rejects.toThrow(
      /ntfy topic/,
    );
  });
});
