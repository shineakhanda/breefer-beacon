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

export const OPENROUTER_MODELS: readonly LLMModelInfo[] = [
  {
    id: 'anthropic/claude-3.7-sonnet',
    displayName: 'Claude 3.7 Sonnet (OpenRouter)',
    contextWindow: 200_000,
    maxOutputTokens: 16_384,
    inputCostPer1MTokensUsd: 3.0,
    outputCostPer1MTokensUsd: 15.0,
    capabilities: {
      tools: true,
      vision: true,
      jsonMode: true,
      streaming: true,
      embeddings: false,
    },
  },
  {
    id: 'openai/gpt-4o-mini',
    displayName: 'GPT-4o Mini (OpenRouter)',
    contextWindow: 128_000,
    maxOutputTokens: 16_384,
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
  {
    id: 'deepseek/deepseek-chat-v3-0324',
    displayName: 'DeepSeek V3 (OpenRouter)',
    contextWindow: 128_000,
    maxOutputTokens: 8_192,
    inputCostPer1MTokensUsd: 0.27,
    outputCostPer1MTokensUsd: 1.1,
    capabilities: {
      tools: true,
      vision: false,
      jsonMode: true,
      streaming: true,
      embeddings: false,
    },
  },
  {
    id: 'google/gemini-2.5-flash',
    displayName: 'Gemini 2.5 Flash (OpenRouter)',
    contextWindow: 1_048_576,
    maxOutputTokens: 65_536,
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
  {
    id: 'meta-llama/llama-3.3-70b-instruct',
    displayName: 'Llama 3.3 70B Instruct (OpenRouter)',
    contextWindow: 131_072,
    maxOutputTokens: 8_192,
    inputCostPer1MTokensUsd: 0.12,
    outputCostPer1MTokensUsd: 0.3,
    capabilities: {
      tools: true,
      vision: false,
      jsonMode: true,
      streaming: true,
      embeddings: false,
    },
  },
];

interface OpenRouterResponseBody {
  model?: string;
  choices?: Array<{
    message?: { content?: string | null };
    delta?: { content?: string | null };
    finish_reason?: string | null;
  }>;
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    total_tokens?: number;
  };
  error?: {
    message?: string;
    code?: number | string;
  };
}

function requireApiKey(credentials: Record<string, string>): string {
  const apiKey = credentials['apiKey']?.trim();
  if (!apiKey) {
    throw new BeaconError({
      code: 'OPENROUTER_MISSING_API_KEY',
      category: 'auth',
      message: 'Missing OpenRouter API key in credential.',
      fixHint: 'Add an OpenRouter API key in Settings -> Credentials and attach it to this node.',
    });
  }
  return apiKey;
}

function mapOpenRouterError(status: number, bodyText: string): BeaconError {
  let message = `OpenRouter API returned HTTP ${status}`;
  try {
    const parsed = JSON.parse(bodyText) as OpenRouterResponseBody;
    if (parsed.error?.message) message = parsed.error.message;
  } catch {
    if (bodyText.trim().length > 0) message = bodyText.slice(0, 300);
  }

  const lower = message.toLowerCase();
  let category: ErrorCategory = 'unknown';
  let retryable = false;
  let fixHint = 'Verify the OpenRouter model ID and request parameters.';

  if (status === 401 || status === 403 || status === 402) {
    category = 'auth';
    fixHint =
      status === 402
        ? 'Insufficient OpenRouter credits. Top up your OpenRouter account or switch providers.'
        : 'Verify your OpenRouter API key in Settings -> Credentials.';
  } else if (status === 429 || lower.includes('rate limit')) {
    category = 'rate_limit';
    retryable = true;
    fixHint = 'OpenRouter rate limit reached. Enable retries on this node or pick another model.';
  } else if (lower.includes('context') || lower.includes('maximum')) {
    category = 'context_length';
    fixHint = 'Reduce prompt length or select a model with a larger context window.';
  } else if (lower.includes('moderation') || lower.includes('safety')) {
    category = 'content_policy';
    fixHint = 'Modify prompt content to comply with upstream moderation rules.';
  } else if (status >= 500) {
    category = 'network';
    retryable = true;
    fixHint = 'OpenRouter upstream returned a server error. Retry the workflow.';
  }

  return new BeaconError({
    code: `OPENROUTER_HTTP_${status}`,
    category,
    message,
    fixHint,
    retryable,
    details: { status },
  });
}

function extractUsage(usage?: OpenRouterResponseBody['usage']): TokenUsage {
  const inputTokens = usage?.prompt_tokens ?? 0;
  const outputTokens = usage?.completion_tokens ?? 0;
  const totalTokens = usage?.total_tokens ?? inputTokens + outputTokens;
  return { inputTokens, outputTokens, totalTokens };
}

function buildPayload(request: LLMGenerateRequest, stream: boolean): Record<string, unknown> {
  return {
    model: request.model,
    messages: request.messages.map((m) => ({ role: m.role, content: m.content })),
    stream,
    ...(request.temperature !== undefined ? { temperature: request.temperature } : {}),
    ...(request.maxTokens !== undefined ? { max_tokens: request.maxTokens } : {}),
    ...(request.jsonMode ? { response_format: { type: 'json_object' } } : {}),
  };
}

export interface OpenRouterProviderOptions {
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  referer?: string;
  appTitle?: string;
}

export function createOpenRouterProvider(
  options: OpenRouterProviderOptions = {},
): LLMProviderAdapter {
  const baseUrl = (options.baseUrl ?? 'https://openrouter.ai/api/v1').replace(/\/+$/, '');
  const fetchFn = options.fetchImpl ?? fetch;
  const referer = options.referer ?? 'https://github.com/breefer-beacon';
  const appTitle = options.appTitle ?? 'Breefer Beacon';

  const makeHeaders = (apiKey: string): Record<string, string> => ({
    'Content-Type': 'application/json',
    Authorization: `Bearer ${apiKey}`,
    'HTTP-Referer': referer,
    'X-Title': appTitle,
  });

  return {
    id: 'openrouter',
    name: 'OpenRouter',
    credentialType: 'openrouter_api_key',
    models: OPENROUTER_MODELS,

    async generate(request: LLMGenerateRequest): Promise<LLMGenerateResponse> {
      const apiKey = requireApiKey(request.credentials);
      const started = Date.now();

      let res: Response;
      try {
        res = await fetchFn(`${baseUrl}/chat/completions`, {
          method: 'POST',
          headers: makeHeaders(apiKey),
          body: JSON.stringify(buildPayload(request, false)),
          signal: request.signal,
        });
      } catch (err) {
        throw new BeaconError({
          code: 'OPENROUTER_NETWORK_ERROR',
          category: 'network',
          message: `Failed to reach OpenRouter: ${err instanceof Error ? err.message : 'network error'}`,
          fixHint: 'Check outbound HTTPS connectivity to openrouter.ai.',
          retryable: true,
          cause: err,
        });
      }

      const rawText = await res.text();
      if (!res.ok) {
        throw mapOpenRouterError(res.status, rawText);
      }

      const body = JSON.parse(rawText) as OpenRouterResponseBody;
      const choice = body.choices?.[0];
      return {
        text: choice?.message?.content ?? '',
        model: body.model ?? request.model,
        finishReason: choice?.finish_reason ?? 'stop',
        usage: extractUsage(body.usage),
        latencyMs: Date.now() - started,
      };
    },

    async *stream(request: LLMGenerateRequest): AsyncIterable<LLMStreamChunk> {
      const apiKey = requireApiKey(request.credentials);

      let res: Response;
      try {
        res = await fetchFn(`${baseUrl}/chat/completions`, {
          method: 'POST',
          headers: makeHeaders(apiKey),
          body: JSON.stringify(buildPayload(request, true)),
          signal: request.signal,
        });
      } catch (err) {
        throw new BeaconError({
          code: 'OPENROUTER_NETWORK_ERROR',
          category: 'network',
          message: `Failed to connect to OpenRouter stream: ${err instanceof Error ? err.message : 'network error'}`,
          fixHint: 'Check outbound HTTPS connectivity to openrouter.ai.',
          retryable: true,
          cause: err,
        });
      }

      if (!res.ok) {
        throw mapOpenRouterError(res.status, await res.text());
      }

      if (!res.body) {
        throw new BeaconError({
          code: 'OPENROUTER_EMPTY_STREAM',
          category: 'network',
          message: 'OpenRouter streaming response had no body.',
          fixHint: 'Disable streaming or retry.',
          retryable: true,
        });
      }

      const reader = res.body.getReader() as ReadableStreamDefaultReader<Uint8Array>;
      const decoder = new TextDecoder();
      let buffer = '';
      let lastUsage: TokenUsage | undefined;
      let lastFinishReason: string | undefined;

      while (true) {
        const chunk = await reader.read();
        if (chunk.done) break;
        buffer += decoder.decode(chunk.value, { stream: true });
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() ?? '';

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith('data:')) continue;
          const payload = trimmed.slice(5).trim();
          if (!payload || payload === '[DONE]') continue;

          const parsed = JSON.parse(payload) as OpenRouterResponseBody;
          if (parsed.usage) lastUsage = extractUsage(parsed.usage);
          const choice = parsed.choices?.[0];
          if (choice?.finish_reason) lastFinishReason = choice.finish_reason;
          const delta = choice?.delta?.content ?? '';
          if (delta.length > 0) {
            yield {
              delta,
              done: false,
              ...(lastUsage ? { usage: lastUsage } : {}),
              ...(lastFinishReason ? { finishReason: lastFinishReason } : {}),
            };
          }
        }
      }

      yield {
        delta: '',
        done: true,
        ...(lastUsage ? { usage: lastUsage } : {}),
        ...(lastFinishReason ? { finishReason: lastFinishReason } : {}),
      };
    },

    async embed(_request: LLMEmbedRequest): Promise<LLMEmbedResponse> {
      throw new BeaconError({
        code: 'OPENROUTER_EMBEDDINGS_UNSUPPORTED',
        category: 'validation',
        message: 'OpenRouter does not provide a unified embeddings endpoint.',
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
        const res = await fetchFn(`${baseUrl}/auth/key`, {
          method: 'GET',
          headers: { Authorization: `Bearer ${apiKey}` },
          signal,
        });
        const latencyMs = Date.now() - started;
        if (!res.ok) {
          const err = mapOpenRouterError(res.status, await res.text());
          return { ok: false, latencyMs, message: `${err.message} (${err.fixHint})` };
        }
        return { ok: true, latencyMs, message: 'OpenRouter API key verified.' };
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

export const openrouterProvider = createOpenRouterProvider();

export const openrouterCredentialType: CredentialTypeDefinition = {
  type: 'openrouter_api_key',
  displayName: 'OpenRouter API Key',
  description: 'API key from openrouter.ai/keys.',
  fields: [
    {
      name: 'apiKey',
      label: 'API Key',
      type: 'secret',
      required: true,
      placeholder: 'sk-or-v1-...',
      helpText: 'Stored envelope-encrypted at rest and never returned to the browser.',
    },
  ],
  async testConnection(secrets, signal) {
    const res = await openrouterProvider.healthCheck(secrets, signal);
    return { ok: res.ok, message: res.message };
  },
};
