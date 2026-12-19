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

export const OPENAI_COMPATIBLE_MODELS: readonly LLMModelInfo[] = [
  {
    id: 'gpt-4o-mini',
    displayName: 'gpt-4o-mini',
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
    id: 'gpt-4o',
    displayName: 'gpt-4o',
    contextWindow: 128_000,
    maxOutputTokens: 16_384,
    inputCostPer1MTokensUsd: 2.5,
    outputCostPer1MTokensUsd: 10.0,
    capabilities: {
      tools: true,
      vision: true,
      jsonMode: true,
      streaming: true,
      embeddings: false,
    },
  },
  {
    id: 'llama3.2',
    displayName: 'llama3.2 (Local / Ollama)',
    contextWindow: 128_000,
    maxOutputTokens: 8_192,
    inputCostPer1MTokensUsd: 0,
    outputCostPer1MTokensUsd: 0,
    capabilities: {
      tools: true,
      vision: false,
      jsonMode: true,
      streaming: true,
      embeddings: false,
    },
  },
  {
    id: 'qwen2.5-coder',
    displayName: 'qwen2.5-coder (Local / Ollama)',
    contextWindow: 32_768,
    maxOutputTokens: 8_192,
    inputCostPer1MTokensUsd: 0,
    outputCostPer1MTokensUsd: 0,
    capabilities: {
      tools: true,
      vision: false,
      jsonMode: true,
      streaming: true,
      embeddings: false,
    },
  },
  {
    id: 'text-embedding-3-small',
    displayName: 'text-embedding-3-small',
    contextWindow: 8_191,
    maxOutputTokens: 0,
    inputCostPer1MTokensUsd: 0.02,
    outputCostPer1MTokensUsd: 0,
    capabilities: {
      tools: false,
      vision: false,
      jsonMode: false,
      streaming: false,
      embeddings: true,
    },
  },
];

interface OpenAIChatResponse {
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
    code?: string;
    type?: string;
  };
}

function mapOpenAIError(status: number, bodyText: string): BeaconError {
  let message = `OpenAI-compatible endpoint returned HTTP ${status}`;
  let errorCode = '';
  try {
    const parsed = JSON.parse(bodyText) as OpenAIChatResponse;
    if (parsed.error?.message) message = parsed.error.message;
    if (parsed.error?.code) errorCode = parsed.error.code;
  } catch {
    if (bodyText.trim().length > 0) message = bodyText.slice(0, 300);
  }

  const lower = `${message} ${errorCode}`.toLowerCase();
  let category: ErrorCategory = 'unknown';
  let retryable = false;
  let fixHint = 'Verify your endpoint URL, model name, and parameters.';

  if (status === 401 || status === 403 || lower.includes('invalid_api_key')) {
    category = 'auth';
    fixHint = 'Check the API key and baseUrl in Settings -> Credentials.';
  } else if (status === 429 || lower.includes('rate_limit')) {
    category = 'rate_limit';
    retryable = true;
    fixHint = 'Rate limit exceeded. Enable retries on this node or reduce request concurrency.';
  } else if (lower.includes('context_length') || lower.includes('maximum context')) {
    category = 'context_length';
    fixHint = 'Shorten the prompt or choose a model with a larger context window.';
  } else if (lower.includes('content_filter') || lower.includes('policy')) {
    category = 'content_policy';
    fixHint = 'Modify the prompt to comply with the endpoint content policy.';
  } else if (status >= 500) {
    category = 'network';
    retryable = true;
    fixHint = 'The upstream LLM server returned a 5xx error. Retry the workflow.';
  }

  return new BeaconError({
    code: `OPENAI_COMPAT_HTTP_${status}`,
    category,
    message,
    fixHint,
    retryable,
    details: { status, errorCode },
  });
}

function resolveEndpoint(
  credentials: Record<string, string>,
  fallbackBaseUrl: string,
): {
  baseUrl: string;
  headers: Record<string, string>;
} {
  const rawBase = (credentials['baseUrl'] ?? fallbackBaseUrl).trim().replace(/\/+$/, '');
  let parsed: URL;
  try {
    parsed = new URL(rawBase);
  } catch (err) {
    throw new BeaconError({
      code: 'INVALID_PROVIDER_BASE_URL',
      category: 'validation',
      message: `Invalid OpenAI-compatible baseUrl "${rawBase}".`,
      fixHint: 'Provide a full URL such as https://api.openai.com/v1 or http://localhost:11434/v1.',
      cause: err,
    });
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new BeaconError({
      code: 'UNSUPPORTED_PROVIDER_PROTOCOL',
      category: 'validation',
      message: `Unsupported protocol "${parsed.protocol}" for OpenAI-compatible endpoint.`,
      fixHint: 'Use http:// or https://.',
    });
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  const apiKey = credentials['apiKey']?.trim();
  if (apiKey) {
    headers['Authorization'] = `Bearer ${apiKey}`;
  }

  return { baseUrl: parsed.toString().replace(/\/+$/, ''), headers };
}

function buildChatBody(request: LLMGenerateRequest, stream: boolean): Record<string, unknown> {
  return {
    model: request.model,
    messages: request.messages.map((m) => ({ role: m.role, content: m.content })),
    stream,
    ...(stream ? { stream_options: { include_usage: true } } : {}),
    ...(request.temperature !== undefined ? { temperature: request.temperature } : {}),
    ...(request.maxTokens !== undefined ? { max_tokens: request.maxTokens } : {}),
    ...(request.jsonMode ? { response_format: { type: 'json_object' } } : {}),
  };
}

function extractUsage(usage?: OpenAIChatResponse['usage']): TokenUsage {
  const inputTokens = usage?.prompt_tokens ?? 0;
  const outputTokens = usage?.completion_tokens ?? 0;
  const totalTokens = usage?.total_tokens ?? inputTokens + outputTokens;
  return { inputTokens, outputTokens, totalTokens };
}

export interface OpenAICompatibleProviderOptions {
  defaultBaseUrl?: string;
  fetchImpl?: typeof fetch;
}

export function createOpenAICompatibleProvider(
  options: OpenAICompatibleProviderOptions = {},
): LLMProviderAdapter {
  const defaultBaseUrl = options.defaultBaseUrl ?? 'https://api.openai.com/v1';
  const fetchFn = options.fetchImpl ?? fetch;

  return {
    id: 'openai_compatible',
    name: 'OpenAI-Compatible',
    credentialType: 'openai_compatible_api',
    models: OPENAI_COMPATIBLE_MODELS,

    async generate(request: LLMGenerateRequest): Promise<LLMGenerateResponse> {
      const { baseUrl, headers } = resolveEndpoint(request.credentials, defaultBaseUrl);
      const started = Date.now();

      let res: Response;
      try {
        res = await fetchFn(`${baseUrl}/chat/completions`, {
          method: 'POST',
          headers,
          body: JSON.stringify(buildChatBody(request, false)),
          signal: request.signal,
        });
      } catch (err) {
        throw new BeaconError({
          code: 'OPENAI_COMPAT_NETWORK_ERROR',
          category: 'network',
          message: `Failed to reach "${baseUrl}": ${err instanceof Error ? err.message : 'network error'}`,
          fixHint: 'Verify the endpoint is running and reachable from the server.',
          retryable: true,
          cause: err,
        });
      }

      const rawText = await res.text();
      if (!res.ok) {
        throw mapOpenAIError(res.status, rawText);
      }

      const body = JSON.parse(rawText) as OpenAIChatResponse;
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
      const { baseUrl, headers } = resolveEndpoint(request.credentials, defaultBaseUrl);

      let res: Response;
      try {
        res = await fetchFn(`${baseUrl}/chat/completions`, {
          method: 'POST',
          headers,
          body: JSON.stringify(buildChatBody(request, true)),
          signal: request.signal,
        });
      } catch (err) {
        throw new BeaconError({
          code: 'OPENAI_COMPAT_NETWORK_ERROR',
          category: 'network',
          message: `Failed to connect to stream at "${baseUrl}": ${err instanceof Error ? err.message : 'network error'}`,
          fixHint: 'Verify the endpoint is running and supports streaming.',
          retryable: true,
          cause: err,
        });
      }

      if (!res.ok) {
        throw mapOpenAIError(res.status, await res.text());
      }

      if (!res.body) {
        throw new BeaconError({
          code: 'OPENAI_COMPAT_EMPTY_STREAM',
          category: 'network',
          message: 'OpenAI-compatible streaming response had no body.',
          fixHint: 'Disable streaming on this node or check proxy buffering.',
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

          const parsed = JSON.parse(payload) as OpenAIChatResponse;
          if (parsed.usage) {
            lastUsage = extractUsage(parsed.usage);
          }
          const choice = parsed.choices?.[0];
          if (choice?.finish_reason) {
            lastFinishReason = choice.finish_reason;
          }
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

    async embed(request: LLMEmbedRequest): Promise<LLMEmbedResponse> {
      const { baseUrl, headers } = resolveEndpoint(request.credentials, defaultBaseUrl);
      const res = await fetchFn(`${baseUrl}/embeddings`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ model: request.model, input: request.texts }),
        signal: request.signal,
      });

      const rawText = await res.text();
      if (!res.ok) {
        throw mapOpenAIError(res.status, rawText);
      }

      const body = JSON.parse(rawText) as {
        data?: Array<{ embedding: number[] }>;
        model?: string;
        usage?: OpenAIChatResponse['usage'];
      };

      return {
        embeddings: (body.data ?? []).map((d) => d.embedding),
        model: body.model ?? request.model,
        usage: extractUsage(body.usage),
      };
    },

    async countTokens(text: string): Promise<number> {
      return Math.max(1, Math.ceil(text.length / 4));
    },

    async healthCheck(
      credentials: Record<string, string>,
      signal: AbortSignal,
    ): Promise<LLMProviderHealth> {
      const started = Date.now();
      try {
        const { baseUrl, headers } = resolveEndpoint(credentials, defaultBaseUrl);
        const res = await fetchFn(`${baseUrl}/models`, {
          method: 'GET',
          headers,
          signal,
        });
        const latencyMs = Date.now() - started;
        if (!res.ok) {
          const err = mapOpenAIError(res.status, await res.text());
          return { ok: false, latencyMs, message: `${err.message} (${err.fixHint})` };
        }
        return { ok: true, latencyMs, message: `Endpoint verified at ${baseUrl}.` };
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

export const openaiCompatibleProvider = createOpenAICompatibleProvider();

export const openaiCompatibleCredentialType: CredentialTypeDefinition = {
  type: 'openai_compatible_api',
  displayName: 'OpenAI-Compatible Endpoint',
  description: 'Self-hosted (Ollama, vLLM, LM Studio) or OpenAI-compatible API endpoint.',
  fields: [
    {
      name: 'baseUrl',
      label: 'Base URL',
      type: 'url',
      required: true,
      placeholder: 'https://api.openai.com/v1 or http://localhost:11434/v1',
      helpText: 'Root v1 URL without /chat/completions.',
    },
    {
      name: 'apiKey',
      label: 'API Key (optional for local)',
      type: 'secret',
      required: false,
      placeholder: 'sk-...',
      helpText: 'Leave blank for unauthenticated local Ollama/vLLM servers.',
    },
  ],
  async testConnection(secrets, signal) {
    const res = await openaiCompatibleProvider.healthCheck(secrets, signal);
    return { ok: res.ok, message: res.message };
  },
};
