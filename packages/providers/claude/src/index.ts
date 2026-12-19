import { BeaconError, type ErrorCategory, type TokenUsage } from '@breefer/core';
import type {
  CredentialTypeDefinition,
  LLMEmbedRequest,
  LLMEmbedResponse,
  LLMGenerateRequest,
  LLMGenerateResponse,
  LLMModelInfo,
  LLMProviderAdapter,
  LLMProviderHealth,
  LLMStreamChunk,
} from '@breefer/sdk';

export const CLAUDE_MODELS: readonly LLMModelInfo[] = [
  {
    id: 'claude-sonnet-4-20250514',
    displayName: 'Claude Sonnet 4',
    contextWindow: 200_000,
    maxOutputTokens: 64_000,
    inputCostPer1MTokensUsd: 3.0,
    outputCostPer1MTokensUsd: 15.0,
    capabilities: {
      tools: true,
      vision: true,
      jsonMode: false,
      streaming: true,
      embeddings: false,
    },
  },
  {
    id: 'claude-3-7-sonnet-20250219',
    displayName: 'Claude 3.7 Sonnet',
    contextWindow: 200_000,
    maxOutputTokens: 16_384,
    inputCostPer1MTokensUsd: 3.0,
    outputCostPer1MTokensUsd: 15.0,
    capabilities: {
      tools: true,
      vision: true,
      jsonMode: false,
      streaming: true,
      embeddings: false,
    },
  },
  {
    id: 'claude-3-5-haiku-20241022',
    displayName: 'Claude 3.5 Haiku',
    contextWindow: 200_000,
    maxOutputTokens: 8_192,
    inputCostPer1MTokensUsd: 0.8,
    outputCostPer1MTokensUsd: 4.0,
    capabilities: {
      tools: true,
      vision: true,
      jsonMode: false,
      streaming: true,
      embeddings: false,
    },
  },
];

interface AnthropicResponseBody {
  model?: string;
  content?: Array<{ type?: string; text?: string }>;
  stop_reason?: string | null;
  usage?: {
    input_tokens?: number;
    output_tokens?: number;
  };
  error?: {
    type?: string;
    message?: string;
  };
}

interface AnthropicStreamEvent {
  type?: string;
  delta?: {
    type?: string;
    text?: string;
    stop_reason?: string | null;
  };
  message?: {
    usage?: {
      input_tokens?: number;
      output_tokens?: number;
    };
  };
  usage?: {
    input_tokens?: number;
    output_tokens?: number;
  };
}

function requireApiKey(credentials: Record<string, string>): string {
  const apiKey = credentials['apiKey']?.trim();
  if (!apiKey) {
    throw new BeaconError({
      code: 'CLAUDE_MISSING_API_KEY',
      category: 'auth',
      message: 'Missing Anthropic API key in credential.',
      fixHint: 'Add an Anthropic API key in Credentials and attach it to this node.',
    });
  }
  return apiKey;
}

function mapAnthropicError(status: number, bodyText: string): BeaconError {
  let message = `Anthropic API returned HTTP ${status}`;
  let errorType = '';
  try {
    const parsed = JSON.parse(bodyText) as AnthropicResponseBody;
    if (parsed.error?.message) message = parsed.error.message;
    if (parsed.error?.type) errorType = parsed.error.type;
  } catch {
    if (bodyText.trim().length > 0) message = bodyText.slice(0, 300);
  }

  const lower = `${message} ${errorType}`.toLowerCase();
  let category: ErrorCategory = 'unknown';
  let retryable = false;
  let fixHint = 'Verify your Anthropic request parameters and model ID.';

  if (status === 401 || status === 403 || lower.includes('authentication')) {
    category = 'auth';
    fixHint = 'Verify your Anthropic API key in Credentials.';
  } else if (status === 429 || lower.includes('rate_limit') || status === 529) {
    category = 'rate_limit';
    retryable = true;
    fixHint = 'Anthropic rate limit or overload reached. Enable retries on this node.';
  } else if (lower.includes('context') || lower.includes('token')) {
    category = 'context_length';
    fixHint = 'Reduce prompt size or lower maxTokens.';
  } else if (lower.includes('safety') || lower.includes('policy')) {
    category = 'content_policy';
    fixHint = 'Modify prompt content to comply with Anthropic usage policies.';
  } else if (status >= 500) {
    category = 'network';
    retryable = true;
    fixHint = 'Anthropic returned a server error. Retry the workflow.';
  }

  return new BeaconError({
    code: `CLAUDE_HTTP_${status}`,
    category,
    message,
    fixHint,
    retryable,
    details: { status, errorType },
  });
}

function buildAnthropicPayload(
  request: LLMGenerateRequest,
  stream: boolean,
): Record<string, unknown> {
  const systemMessages = request.messages.filter((m) => m.role === 'system');
  const chatMessages = request.messages.filter((m) => m.role !== 'system');

  const payload: Record<string, unknown> = {
    model: request.model,
    max_tokens: request.maxTokens ?? 1024,
    stream,
    messages: chatMessages.map((m) => ({
      role: m.role === 'assistant' ? 'assistant' : 'user',
      content: m.content,
    })),
    ...(request.temperature !== undefined ? { temperature: request.temperature } : {}),
  };

  if (systemMessages.length > 0) {
    payload['system'] = systemMessages.map((m) => m.content).join('\n\n');
  }

  return payload;
}

export interface ClaudeProviderOptions {
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  anthropicVersion?: string;
}

export function createClaudeProvider(options: ClaudeProviderOptions = {}): LLMProviderAdapter {
  const baseUrl = (options.baseUrl ?? 'https://api.anthropic.com/v1').replace(/\/+$/, '');
  const fetchFn = options.fetchImpl ?? fetch;
  const anthropicVersion = options.anthropicVersion ?? '2023-06-01';

  const makeHeaders = (apiKey: string): Record<string, string> => ({
    'Content-Type': 'application/json',
    'x-api-key': apiKey,
    'anthropic-version': anthropicVersion,
  });

  return {
    id: 'claude',
    name: 'Anthropic Claude',
    credentialType: 'anthropic_api_key',
    models: CLAUDE_MODELS,

    async generate(request: LLMGenerateRequest): Promise<LLMGenerateResponse> {
      const apiKey = requireApiKey(request.credentials);
      const started = Date.now();

      let res: Response;
      try {
        res = await fetchFn(`${baseUrl}/messages`, {
          method: 'POST',
          headers: makeHeaders(apiKey),
          body: JSON.stringify(buildAnthropicPayload(request, false)),
          signal: request.signal,
        });
      } catch (err) {
        throw new BeaconError({
          code: 'CLAUDE_NETWORK_ERROR',
          category: 'network',
          message: `Failed to reach Anthropic API: ${err instanceof Error ? err.message : 'network error'}`,
          fixHint: 'Check outbound HTTPS connectivity to api.anthropic.com.',
          retryable: true,
          cause: err,
        });
      }

      const rawText = await res.text();
      if (!res.ok) {
        throw mapAnthropicError(res.status, rawText);
      }

      const body = JSON.parse(rawText) as AnthropicResponseBody;
      const text = (body.content ?? [])
        .filter((c) => c.type === 'text' || c.text !== undefined)
        .map((c) => c.text ?? '')
        .join('');
      const inputTokens = body.usage?.input_tokens ?? 0;
      const outputTokens = body.usage?.output_tokens ?? 0;

      return {
        text,
        model: body.model ?? request.model,
        finishReason: body.stop_reason ?? 'end_turn',
        usage: {
          inputTokens,
          outputTokens,
          totalTokens: inputTokens + outputTokens,
        },
        latencyMs: Date.now() - started,
      };
    },

    async *stream(request: LLMGenerateRequest): AsyncIterable<LLMStreamChunk> {
      const apiKey = requireApiKey(request.credentials);

      let res: Response;
      try {
        res = await fetchFn(`${baseUrl}/messages`, {
          method: 'POST',
          headers: makeHeaders(apiKey),
          body: JSON.stringify(buildAnthropicPayload(request, true)),
          signal: request.signal,
        });
      } catch (err) {
        throw new BeaconError({
          code: 'CLAUDE_NETWORK_ERROR',
          category: 'network',
          message: `Failed to connect to Anthropic stream: ${err instanceof Error ? err.message : 'network error'}`,
          fixHint: 'Check outbound HTTPS connectivity to api.anthropic.com.',
          retryable: true,
          cause: err,
        });
      }

      if (!res.ok) {
        throw mapAnthropicError(res.status, await res.text());
      }

      if (!res.body) {
        throw new BeaconError({
          code: 'CLAUDE_EMPTY_STREAM',
          category: 'network',
          message: 'Anthropic streaming response had no body.',
          fixHint: 'Disable streaming or retry.',
          retryable: true,
        });
      }

      const reader = res.body.getReader() as ReadableStreamDefaultReader<Uint8Array>;
      const decoder = new TextDecoder();
      let buffer = '';
      let inputTokens = 0;
      let outputTokens = 0;
      let finishReason: string | undefined;

      while (true) {
        const chunk = await reader.read();
        if (chunk.done) break;
        buffer += decoder.decode(chunk.value, { stream: true });
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() ?? '';

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith('data:')) continue;
          const jsonStr = trimmed.slice(5).trim();
          if (!jsonStr || jsonStr === '[DONE]') continue;

          const event = JSON.parse(jsonStr) as AnthropicStreamEvent;
          if (event.type === 'message_start' && event.message?.usage?.input_tokens !== undefined) {
            inputTokens = event.message.usage.input_tokens;
          }
          if (event.type === 'message_delta') {
            if (event.usage?.output_tokens !== undefined) {
              outputTokens = event.usage.output_tokens;
            }
            if (event.delta?.stop_reason) {
              finishReason = event.delta.stop_reason;
            }
          }
          if (event.type === 'content_block_delta' && event.delta?.text) {
            const usage: TokenUsage = {
              inputTokens,
              outputTokens,
              totalTokens: inputTokens + outputTokens,
            };
            yield {
              delta: event.delta.text,
              done: false,
              usage,
              ...(finishReason ? { finishReason } : {}),
            };
          }
        }
      }

      yield {
        delta: '',
        done: true,
        usage: {
          inputTokens,
          outputTokens,
          totalTokens: inputTokens + outputTokens,
        },
        ...(finishReason ? { finishReason } : {}),
      };
    },

    async embed(_request: LLMEmbedRequest): Promise<LLMEmbedResponse> {
      throw new BeaconError({
        code: 'CLAUDE_EMBEDDINGS_UNSUPPORTED',
        category: 'validation',
        message: 'Anthropic Claude does not expose a native embeddings endpoint.',
        fixHint: 'Use Gemini or an OpenAI-Compatible provider for embeddings.',
      });
    },

    async countTokens(text: string): Promise<number> {
      return Math.max(1, Math.ceil(text.length / 4));
    },

    async healthCheck(
      credentials: Record<string, string>,
      signal: AbortSignal,
    ): Promise<LLMProviderHealth> {
      const apiKey = requireApiKey(credentials);
      const started = Date.now();
      try {
        const res = await fetchFn(`${baseUrl}/models`, {
          method: 'GET',
          headers: makeHeaders(apiKey),
          signal,
        });
        const latencyMs = Date.now() - started;
        if (!res.ok) {
          const err = mapAnthropicError(res.status, await res.text());
          return { ok: false, latencyMs, message: `${err.message} (${err.fixHint})` };
        }
        return { ok: true, latencyMs, message: 'Anthropic API key verified.' };
      } catch (err) {
        return {
          ok: false,
          latencyMs: Date.now() - started,
          message: err instanceof Error ? err.message : 'Network error',
        };
      }
    },
  };
}

export const claudeProvider = createClaudeProvider();

export const claudeCredentialType: CredentialTypeDefinition = {
  type: 'anthropic_api_key',
  displayName: 'Anthropic API Key',
  description: 'API key from console.anthropic.com.',
  fields: [
    {
      name: 'apiKey',
      label: 'API Key',
      type: 'secret',
      required: true,
      placeholder: 'sk-ant-...',
      helpText: 'Stored envelope-encrypted at rest and never returned to the browser.',
    },
  ],
  async testConnection(secrets, signal) {
    const res = await claudeProvider.healthCheck(secrets, signal);
    return { ok: res.ok, message: res.message };
  },
};
