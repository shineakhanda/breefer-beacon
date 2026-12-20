import {
  assertSafeOutboundUrl,
  BeaconError,
  interpolateTemplate,
  type SsrfPolicyOptions,
} from '@breefer/core';
import { defineNode, type CredentialTypeDefinition, type NodeDefinition } from '@breefer/sdk';

export interface NotifyNodeOptions {
  fetchImpl?: typeof fetch;
  ssrfOptions?: SsrfPolicyOptions;
  timeoutMs?: number;
}

function validateWebhookUrl(value: string): { ok: boolean; message: string } {
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'https:') {
      return { ok: false, message: 'Webhook URL must use https://.' };
    }
    return {
      ok: true,
      message: 'Webhook URL format is valid. Run the node once to verify delivery.',
    };
  } catch {
    return { ok: false, message: 'Webhook URL is not a valid URL.' };
  }
}

export const slackWebhookCredentialType: CredentialTypeDefinition = {
  type: 'slack_webhook',
  displayName: 'Slack Incoming Webhook',
  description: 'Incoming webhook URL for posting messages into a Slack channel.',
  fields: [
    {
      name: 'webhookUrl',
      label: 'Webhook URL',
      type: 'secret',
      required: true,
      placeholder: 'https://hooks.slack.com/services/T000/B000/XXXX',
      helpText: 'Create an incoming webhook in your Slack app or workspace integrations.',
    },
  ],
  async testConnection(secrets) {
    return validateWebhookUrl(secrets['webhookUrl'] ?? '');
  },
};

export const discordWebhookCredentialType: CredentialTypeDefinition = {
  type: 'discord_webhook',
  displayName: 'Discord Webhook',
  description: 'Webhook URL for posting messages into a Discord channel.',
  fields: [
    {
      name: 'webhookUrl',
      label: 'Webhook URL',
      type: 'secret',
      required: true,
      placeholder: 'https://discord.com/api/webhooks/123456/abc...',
      helpText: 'Channel Settings → Integrations → Webhooks → Copy Webhook URL.',
    },
  ],
  async testConnection(secrets) {
    return validateWebhookUrl(secrets['webhookUrl'] ?? '');
  },
};

export const telegramBotCredentialType: CredentialTypeDefinition = {
  type: 'telegram_bot',
  displayName: 'Telegram Bot',
  description: 'Bot token from @BotFather plus an optional default chat ID.',
  fields: [
    {
      name: 'botToken',
      label: 'Bot Token',
      type: 'secret',
      required: true,
      placeholder: '123456789:AA...',
      helpText: 'Create a bot with @BotFather in Telegram.',
    },
    {
      name: 'defaultChatId',
      label: 'Default Chat ID (optional)',
      type: 'string',
      required: false,
      placeholder: '-1001234567890 or @channel',
      helpText: 'Used when the node chat ID is blank.',
    },
  ],
  async testConnection(secrets, signal) {
    const token = (secrets['botToken'] ?? '').trim();
    if (!token) return { ok: false, message: 'Bot token is required.' };
    try {
      const response = await fetch(
        `https://api.telegram.org/bot${encodeURIComponent(token)}/getMe`,
        { signal },
      );
      const body = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        description?: string;
        result?: { username?: string };
      };
      if (response.ok && body.ok) {
        return {
          ok: true,
          message: `Telegram bot verified${body.result?.username ? ` (@${body.result.username})` : ''}.`,
        };
      }
      return {
        ok: false,
        message: body.description ?? `Telegram returned HTTP ${response.status}.`,
      };
    } catch {
      return { ok: false, message: 'Could not reach the Telegram Bot API.' };
    }
  },
};

function requiredCredential(
  credentials: Record<string, string>,
  field: string,
  credentialType: string,
): string {
  const value = (credentials[field] ?? '').trim();
  if (!value) {
    throw new BeaconError({
      code: 'NOTIFICATION_CREDENTIAL_MISSING',
      category: 'validation',
      message: `Missing "${field}" on the ${credentialType} credential.`,
      fixHint: `Create a "${credentialType}" credential and select it in the node inspector.`,
    });
  }
  return value;
}

async function readResponseBody(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return null;
  if ((response.headers.get('content-type') ?? '').includes('application/json')) {
    try {
      return JSON.parse(text) as unknown;
    } catch {
      return text;
    }
  }
  return text;
}

function parseArrayParameter(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    try {
      const parsed: unknown = JSON.parse(value);
      if (Array.isArray(parsed)) return parsed;
    } catch {
      // fall through
    }
  }
  return [];
}

function httpFailure(service: string, response: Response, body: unknown): BeaconError {
  const retryable = response.status === 429 || response.status >= 500;
  return new BeaconError({
    code: `${service.toUpperCase()}_HTTP_${response.status}`,
    category:
      response.status === 401 || response.status === 403
        ? 'auth'
        : retryable
          ? 'network'
          : 'validation',
    message: `${service} returned HTTP ${response.status}.`,
    fixHint: `Check the ${service} credential and endpoint, then retry.`,
    retryable,
    details: { status: response.status, body },
  });
}

export function createSlackMessageNode(options: NotifyNodeOptions = {}): NodeDefinition {
  const fetchFn = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? 10_000;

  return defineNode({
    id: 'breefer.slackMessage',
    name: 'Slack Message',
    version: '1.0.0',
    category: 'Messaging',
    icon: 'message',
    description:
      'Posts a templated message (with optional Block Kit blocks) to a Slack incoming webhook.',
    inputs: [{ name: 'main', type: 'json' }],
    outputs: [{ name: 'main', type: 'json', description: 'Delivery status and Slack response.' }],
    parameters: [
      {
        name: 'text',
        label: 'Message Text',
        type: 'textarea',
        required: true,
        defaultValue: 'Alert: {{input.message}}',
        ui: { rows: 3, supportsTemplates: true },
      },
      {
        name: 'blocks',
        label: 'Block Kit Blocks (JSON array)',
        type: 'json',
        required: false,
        defaultValue: [],
        ui: { rows: 4, helpText: 'Optional Slack Block Kit array.' },
      },
      {
        name: 'channel',
        label: 'Channel Override (optional)',
        type: 'string',
        required: false,
        defaultValue: '',
      },
    ],
    credentials: [
      {
        type: 'slack_webhook',
        required: true,
        description: 'Slack incoming webhook URL credential.',
      },
    ],
    examples: [
      {
        name: 'Post Alert To Slack',
        workflow: {
          nodes: [
            {
              id: 'slack-1',
              type: 'breefer.slackMessage',
              name: 'Post To Slack',
              position: { x: 260, y: 120 },
              parameters: { text: 'Workflow alert: {{input.message}}' },
            },
          ],
          edges: [],
        },
      },
    ],
    async execute(context) {
      const webhookUrl = requiredCredential(context.credentials, 'webhookUrl', 'slack_webhook');
      const url = await assertSafeOutboundUrl(webhookUrl, options.ssrfOptions);
      const text = interpolateTemplate(
        typeof context.parameters['text'] === 'string' ? context.parameters['text'] : '',
        { input: context.input },
      );
      const blocks = parseArrayParameter(context.parameters['blocks']);
      const channel =
        typeof context.parameters['channel'] === 'string' && context.parameters['channel'].trim()
          ? interpolateTemplate(context.parameters['channel'], { input: context.input })
          : '';
      const payload: Record<string, unknown> = { text };
      if (blocks.length > 0) payload['blocks'] = blocks;
      if (channel) payload['channel'] = channel;

      context.reportProgress(35, 'Posting message to Slack');
      let response: Response;
      try {
        response = await fetchFn(url.toString(), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
          signal: AbortSignal.any([context.signal, AbortSignal.timeout(timeoutMs)]),
        });
      } catch (err) {
        if (context.signal.aborted) {
          throw new BeaconError({
            code: 'SLACK_CANCELLED',
            category: 'cancelled',
            message: 'Slack message delivery was cancelled.',
            fixHint: 'Re-run the workflow when ready.',
            cause: err,
          });
        }
        throw new BeaconError({
          code: 'SLACK_NETWORK_ERROR',
          category: 'network',
          message: 'Could not reach the Slack webhook endpoint.',
          fixHint: 'Verify network connectivity and the Slack webhook URL credential.',
          retryable: true,
          cause: err,
        });
      }
      const body = await readResponseBody(response);
      if (!response.ok) throw httpFailure('Slack', response, body);
      context.reportProgress(100, 'Slack message delivered');
      return {
        port: 'main',
        data: {
          ...context.input,
          delivered: true,
          service: 'slack',
          status: response.status,
          response: body,
        },
      };
    },
  });
}

export function createDiscordWebhookNode(options: NotifyNodeOptions = {}): NodeDefinition {
  const fetchFn = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? 10_000;

  return defineNode({
    id: 'breefer.discordWebhook',
    name: 'Discord Webhook',
    version: '1.0.0',
    category: 'Messaging',
    icon: 'message',
    description: 'Posts a templated message and optional embeds to a Discord webhook.',
    inputs: [{ name: 'main', type: 'json' }],
    outputs: [{ name: 'main', type: 'json', description: 'Delivery status and Discord response.' }],
    parameters: [
      {
        name: 'content',
        label: 'Message Content',
        type: 'textarea',
        required: true,
        defaultValue: '{{input.message}}',
        ui: { rows: 3, supportsTemplates: true },
      },
      {
        name: 'embeds',
        label: 'Embeds (JSON array)',
        type: 'json',
        required: false,
        defaultValue: [],
        ui: { rows: 4, helpText: 'Optional Discord embed objects.' },
      },
      {
        name: 'username',
        label: 'Username Override (optional)',
        type: 'string',
        required: false,
        defaultValue: '',
      },
    ],
    credentials: [
      {
        type: 'discord_webhook',
        required: true,
        description: 'Discord channel webhook URL credential.',
      },
    ],
    examples: [
      {
        name: 'Post Update To Discord',
        workflow: {
          nodes: [
            {
              id: 'discord-1',
              type: 'breefer.discordWebhook',
              name: 'Post To Discord',
              position: { x: 260, y: 120 },
              parameters: { content: 'Update: {{input.message}}' },
            },
          ],
          edges: [],
        },
      },
    ],
    async execute(context) {
      const webhookUrl = requiredCredential(context.credentials, 'webhookUrl', 'discord_webhook');
      const url = await assertSafeOutboundUrl(webhookUrl, options.ssrfOptions);
      const content = interpolateTemplate(
        typeof context.parameters['content'] === 'string' ? context.parameters['content'] : '',
        { input: context.input },
      );
      const embeds = parseArrayParameter(context.parameters['embeds']);
      if (!content.trim() && embeds.length === 0) {
        throw new BeaconError({
          code: 'DISCORD_EMPTY_MESSAGE',
          category: 'validation',
          message: 'Discord webhook requires message content or at least one embed.',
          fixHint: 'Provide content or an embeds array.',
        });
      }
      const username =
        typeof context.parameters['username'] === 'string' && context.parameters['username'].trim()
          ? interpolateTemplate(context.parameters['username'], { input: context.input })
          : '';
      const payload: Record<string, unknown> = {};
      if (content.trim()) payload['content'] = content;
      if (embeds.length > 0) payload['embeds'] = embeds;
      if (username) payload['username'] = username;

      context.reportProgress(35, 'Posting message to Discord');
      let response: Response;
      try {
        response = await fetchFn(url.toString(), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
          signal: AbortSignal.any([context.signal, AbortSignal.timeout(timeoutMs)]),
        });
      } catch (err) {
        if (context.signal.aborted) {
          throw new BeaconError({
            code: 'DISCORD_CANCELLED',
            category: 'cancelled',
            message: 'Discord message delivery was cancelled.',
            fixHint: 'Re-run the workflow when ready.',
            cause: err,
          });
        }
        throw new BeaconError({
          code: 'DISCORD_NETWORK_ERROR',
          category: 'network',
          message: 'Could not reach the Discord webhook endpoint.',
          fixHint: 'Verify network connectivity and the Discord webhook URL credential.',
          retryable: true,
          cause: err,
        });
      }
      const body = await readResponseBody(response);
      if (!response.ok) throw httpFailure('Discord', response, body);
      context.reportProgress(100, 'Discord message delivered');
      return {
        port: 'main',
        data: {
          ...context.input,
          delivered: true,
          service: 'discord',
          status: response.status,
          response: body,
        },
      };
    },
  });
}

export function createTelegramSendNode(options: NotifyNodeOptions = {}): NodeDefinition {
  const fetchFn = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? 10_000;

  return defineNode({
    id: 'breefer.telegramSend',
    name: 'Telegram Message',
    version: '1.0.0',
    category: 'Messaging',
    icon: 'send',
    description: 'Sends a message through the Telegram Bot API using a bot token credential.',
    inputs: [{ name: 'main', type: 'json' }],
    outputs: [
      { name: 'main', type: 'json', description: 'Delivery status and Telegram message ID.' },
    ],
    parameters: [
      {
        name: 'chatId',
        label: 'Chat ID (optional)',
        type: 'string',
        required: false,
        defaultValue: '',
        ui: {
          supportsTemplates: true,
          placeholder: '-1001234567890 or @channel',
          helpText: 'Falls back to the credential defaultChatId when blank.',
        },
      },
      {
        name: 'text',
        label: 'Message Text',
        type: 'textarea',
        required: true,
        defaultValue: '{{input.message}}',
        ui: { rows: 3, supportsTemplates: true },
      },
      {
        name: 'parseMode',
        label: 'Parse Mode',
        type: 'select',
        required: false,
        defaultValue: 'plain',
        options: [
          { label: 'Plain text', value: 'plain' },
          { label: 'MarkdownV2', value: 'MarkdownV2' },
          { label: 'HTML', value: 'HTML' },
        ],
      },
      {
        name: 'disableNotification',
        label: 'Send Silently',
        type: 'boolean',
        required: false,
        defaultValue: false,
      },
    ],
    credentials: [
      {
        type: 'telegram_bot',
        required: true,
        description: 'Telegram Bot token and optional default chat ID.',
      },
    ],
    examples: [
      {
        name: 'Send Telegram Message',
        workflow: {
          nodes: [
            {
              id: 'tg-1',
              type: 'breefer.telegramSend',
              name: 'Send Telegram',
              position: { x: 260, y: 120 },
              parameters: { text: 'Update: {{input.message}}' },
            },
          ],
          edges: [],
        },
      },
    ],
    async execute(context) {
      const token = requiredCredential(context.credentials, 'botToken', 'telegram_bot');
      const chatParam =
        typeof context.parameters['chatId'] === 'string'
          ? interpolateTemplate(context.parameters['chatId'], { input: context.input }).trim()
          : '';
      const chatId = chatParam || (context.credentials['defaultChatId'] ?? '').trim();
      if (!chatId) {
        throw new BeaconError({
          code: 'TELEGRAM_CHAT_ID_MISSING',
          category: 'validation',
          message: 'No Telegram chat ID was provided.',
          fixHint: 'Set the node chatId or the credential defaultChatId.',
        });
      }
      const text = interpolateTemplate(
        typeof context.parameters['text'] === 'string' ? context.parameters['text'] : '',
        { input: context.input },
      );
      const parseMode =
        typeof context.parameters['parseMode'] === 'string'
          ? context.parameters['parseMode']
          : 'plain';
      const payload: Record<string, unknown> = {
        chat_id: chatId,
        text,
        disable_notification: context.parameters['disableNotification'] === true,
      };
      if (parseMode !== 'plain') payload['parse_mode'] = parseMode;

      context.reportProgress(35, 'Sending Telegram message');
      let response: Response;
      try {
        response = await fetchFn(
          `https://api.telegram.org/bot${encodeURIComponent(token)}/sendMessage`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
            signal: AbortSignal.any([context.signal, AbortSignal.timeout(timeoutMs)]),
          },
        );
      } catch (err) {
        if (context.signal.aborted) {
          throw new BeaconError({
            code: 'TELEGRAM_CANCELLED',
            category: 'cancelled',
            message: 'Telegram message delivery was cancelled.',
            fixHint: 'Re-run the workflow when ready.',
            cause: err,
          });
        }
        throw new BeaconError({
          code: 'TELEGRAM_NETWORK_ERROR',
          category: 'network',
          message: 'Could not reach the Telegram Bot API.',
          fixHint: 'Verify network connectivity and the Telegram bot token credential.',
          retryable: true,
          cause: err,
        });
      }
      const body = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        description?: string;
        result?: { message_id?: number };
      };
      if (!response.ok || body.ok === false) {
        throw new BeaconError({
          code: `TELEGRAM_HTTP_${response.status}`,
          category: response.status === 401 || response.status === 403 ? 'auth' : 'validation',
          message: body.description ?? `Telegram returned HTTP ${response.status}.`,
          fixHint: 'Check the Telegram bot token, chat ID, and parse mode.',
          retryable: response.status === 429 || response.status >= 500,
          details: { status: response.status, description: body.description ?? null },
        });
      }
      context.reportProgress(100, 'Telegram message delivered');
      return {
        port: 'main',
        data: {
          ...context.input,
          delivered: true,
          service: 'telegram',
          status: response.status,
          messageId: body.result?.message_id ?? null,
        },
      };
    },
  });
}

export function createNtfyPublishNode(options: NotifyNodeOptions = {}): NodeDefinition {
  const fetchFn = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? 10_000;

  return defineNode({
    id: 'breefer.ntfyPublish',
    name: 'ntfy Publish',
    version: '1.0.0',
    category: 'Messaging',
    icon: 'bell',
    description: 'Publishes a push notification to any ntfy.sh or self-hosted ntfy server.',
    inputs: [{ name: 'main', type: 'json' }],
    outputs: [{ name: 'main', type: 'json', description: 'Delivery status and ntfy response.' }],
    parameters: [
      {
        name: 'serverUrl',
        label: 'Server URL',
        type: 'string',
        required: true,
        defaultValue: 'https://ntfy.sh',
      },
      {
        name: 'topic',
        label: 'Topic',
        type: 'string',
        required: true,
        defaultValue: 'breefer-alerts',
        ui: { helpText: 'Letters, numbers, underscores, and dashes only.' },
      },
      {
        name: 'message',
        label: 'Message',
        type: 'textarea',
        required: true,
        defaultValue: 'Alert: {{input.message}}',
        ui: { rows: 3, supportsTemplates: true },
      },
      {
        name: 'title',
        label: 'Title',
        type: 'string',
        required: false,
        defaultValue: 'Breefer Beacon',
        ui: { supportsTemplates: true },
      },
      {
        name: 'priority',
        label: 'Priority',
        type: 'select',
        required: false,
        defaultValue: '3',
        options: [
          { label: '1 — Min', value: '1' },
          { label: '2 — Low', value: '2' },
          { label: '3 — Default', value: '3' },
          { label: '4 — High', value: '4' },
          { label: '5 — Urgent', value: '5' },
        ],
      },
      {
        name: 'tags',
        label: 'Tags (comma-separated)',
        type: 'string',
        required: false,
        defaultValue: 'bell',
        ui: { placeholder: 'warning,robot' },
      },
      {
        name: 'click',
        label: 'Click URL (optional)',
        type: 'string',
        required: false,
        defaultValue: '',
        ui: { supportsTemplates: true },
      },
    ],
    credentials: [
      {
        type: 'http_bearer',
        required: false,
        description: 'Optional Bearer token for protected ntfy topics.',
      },
    ],
    examples: [
      {
        name: 'Push Alert Via ntfy',
        workflow: {
          nodes: [
            {
              id: 'ntfy-1',
              type: 'breefer.ntfyPublish',
              name: 'Publish ntfy Alert',
              position: { x: 260, y: 120 },
              parameters: {
                topic: 'ops-alerts',
                message: 'Alert: {{input.message}}',
                priority: '4',
              },
            },
          ],
          edges: [],
        },
      },
    ],
    async execute(context) {
      const serverUrlRaw =
        typeof context.parameters['serverUrl'] === 'string' &&
        context.parameters['serverUrl'].trim()
          ? context.parameters['serverUrl'].trim()
          : 'https://ntfy.sh';
      const serverUrl = await assertSafeOutboundUrl(serverUrlRaw, options.ssrfOptions);
      const topic = (
        typeof context.parameters['topic'] === 'string' ? context.parameters['topic'] : ''
      ).trim();
      if (!/^[A-Za-z0-9_-]{1,128}$/.test(topic)) {
        throw new BeaconError({
          code: 'INVALID_NTFY_TOPIC',
          category: 'validation',
          message: 'ntfy topic must contain only letters, numbers, underscores, or dashes.',
          fixHint: 'Use a topic such as "ops-alerts".',
        });
      }
      const message = interpolateTemplate(
        typeof context.parameters['message'] === 'string' ? context.parameters['message'] : '',
        { input: context.input },
      );
      const titleRaw =
        typeof context.parameters['title'] === 'string' ? context.parameters['title'] : '';
      const title = titleRaw ? interpolateTemplate(titleRaw, { input: context.input }) : '';
      const priorityRaw = Number(context.parameters['priority'] ?? 3);
      const priority = Number.isFinite(priorityRaw)
        ? Math.max(1, Math.min(5, Math.trunc(priorityRaw)))
        : 3;
      const tags = (
        typeof context.parameters['tags'] === 'string' ? context.parameters['tags'] : ''
      )
        .split(',')
        .map((tag) => tag.trim())
        .filter(Boolean);
      const clickRaw =
        typeof context.parameters['click'] === 'string' ? context.parameters['click'].trim() : '';
      const click = clickRaw ? interpolateTemplate(clickRaw, { input: context.input }) : '';
      const token = (context.credentials['token'] ?? '').trim();

      const payload: Record<string, unknown> = { topic, message, priority };
      if (title) payload['title'] = title;
      if (tags.length > 0) payload['tags'] = tags;
      if (click) payload['click'] = click;
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers['Authorization'] = `Bearer ${token}`;

      context.reportProgress(35, `Publishing ntfy topic ${topic}`);
      let response: Response;
      try {
        response = await fetchFn(serverUrl.toString().replace(/\/+$/, ''), {
          method: 'POST',
          headers,
          body: JSON.stringify(payload),
          signal: AbortSignal.any([context.signal, AbortSignal.timeout(timeoutMs)]),
        });
      } catch (err) {
        if (context.signal.aborted) {
          throw new BeaconError({
            code: 'NTFY_CANCELLED',
            category: 'cancelled',
            message: 'ntfy publish was cancelled.',
            fixHint: 'Re-run the workflow when ready.',
            cause: err,
          });
        }
        throw new BeaconError({
          code: 'NTFY_NETWORK_ERROR',
          category: 'network',
          message: 'Could not reach the ntfy server.',
          fixHint: 'Verify the server URL and network connectivity.',
          retryable: true,
          cause: err,
        });
      }
      const body = await readResponseBody(response);
      if (!response.ok) throw httpFailure('ntfy', response, body);
      context.reportProgress(100, 'ntfy notification published');
      return {
        port: 'main',
        data: {
          ...context.input,
          delivered: true,
          service: 'ntfy',
          topic,
          status: response.status,
          response: body,
        },
      };
    },
  });
}

export const slackMessageNode = createSlackMessageNode();
export const discordWebhookNode = createDiscordWebhookNode();
export const telegramSendNode = createTelegramSendNode();
export const ntfyPublishNode = createNtfyPublishNode();

export const notificationNodes: readonly NodeDefinition[] = [
  slackMessageNode,
  discordWebhookNode,
  telegramSendNode,
  ntfyPublishNode,
];

export const notificationCredentialTypes: readonly CredentialTypeDefinition[] = [
  slackWebhookCredentialType,
  discordWebhookCredentialType,
  telegramBotCredentialType,
];
