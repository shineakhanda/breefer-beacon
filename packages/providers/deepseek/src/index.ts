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

export const DEEPSEEK_MODELS: readonly LLMModelInfo[] = [
  {
    id: 'deepseek-chat',
    displayName: 'DeepSeek Chat (V3)',
    contextWindow: 64_000,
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
    id: 'deepseek-reasoner',
    displayName: 'DeepSeek Reasoner (R1)',
    contextWindow: 64_000,
    maxOutputTokens: 8_192,
    inputCostPer1MTokensUsd: 0.55,
    outputCostPer1MTokensUsd: 2.19,
    capabilities: {
      tools: false,
      vision: false,
      jsonMode: false,
      streaming: true,
      embeddings: false,
    },
  },
];

interface DeepSeekResponseBody {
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
  };
}

function requireApiKey(credentials: Record<string, string>): string {
  const apiKey = credentials['apiKey']?.trim();
  if (!apiKey) {
    throw new BeaconError({
      code: 'DEEPSEEK_MISSING_API_KEY',
      category: 'auth',
      message: 'Missing DeepSeek API key in credential.',
      fixHint: 'Add a DeepSeek API key in Credentials and attach it to this node.',
    });
  }
  return apiKey;
}

function mapDeepSeekError(status: number, bodyText: string): BeaconError {
  let message = `DeepSeek API returned HTTP ${status}`;
  try {
    const parsed = JSON.parse(bodyText) as DeepSeekResponseBody;
    if (parsed.error?.message) message = parsed.error.message;
  } catch {
    if (bodyText.trim().length > 0) message = bodyText.slice(0, 300);
  }

  let category: ErrorCategory = 'unknown';
  let retryable = false;
  let fixHint = 'Verify your DeepSeek API key and request parameters.';

  if (status === 401 || status === 403 || status === 402) {
    category = 'auth';
    fixHint =
      status === 402
        ? 'Insufficient DeepSeek balance. Top up your account or switch providers.'
        : 'Verify your DeepSeek API key in Credentials.';
  } else if (status === 429) {
    category = 'rate_limit';
    retryable = true;
    fixHint = 'DeepSeek rate limit reached. Enable retries on this node.';
  } else if (status >= 500) {
    category = 'network';
    retryable = true;
    fixHint = 'DeepSeek returned a server error. Retry the workflow.';
  }

  return new BeaconError({
    code: `DEEPSEEK_HTTP_${status}`,
    category,
    message,
    fixHint,
    retryable,
    details: { status },
  });
}

function extractUsage(usage?: DeepSeekResponseBody['usage']): TokenUsage {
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

export interface DeepSeekProviderOptions {
  baseUrl?: string;
  fetchImpl?: typeof fetch;
}

export function createDeepSeekProvider(options: DeepSeekProviderOptions = {}): LLMProviderAdapter {
  const baseUrl = (options.baseUrl ?? 'https://api.deepseek.com/v1').replace(/\/+$/, '');
  const fetchFn = options.fetchImpl ?? fetch;

  return {
    id: 'deepseek',
    name: 'DeepSeek',
    credentialType: 'deepseek_api_key',
    models: DEEPSEEK_MODELS,

    async generate(request: LLMGenerateRequest): Promise<LLMGenerateResponse> {
      const apiKey = requireApiKey(request.credentials);
      const started = Date.now();

      let res: Response;
      try {
        res = await fetchFn(`${baseUrl}/chat/completions`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify(buildPayload(request, false)),
          signal: request.signal,
        });
      } catch (err) {
        throw new BeaconError({
          code: 'DEEPSEEK_NETWORK_ERROR',
          category: 'network',
          message: `Failed to reach DeepSeek API: ${err instanceof Error ? err.message : 'network error'}`,
          fixHint: 'Check outbound HTTPS connectivity to api.deepseek.com.',
          retryable: true,
          cause: err,
        });
      }

      const rawText = await res.text();
      if (!res.ok) throw mapDeepSeekError(res.status, rawText);

      const body = JSON.parse(rawText) as DeepSeekResponseBody;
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
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify(buildPayload(request, true)),
          signal: request.signal,
        });
      } catch (err) {
        throw new BeaconError({
          code: 'DEEPSEEK_NETWORK_ERROR',
          category: 'network',
          message: `Failed to connect to DeepSeek stream: ${err instanceof Error ? err.message : 'network error'}`,
          fixHint: 'Check outbound HTTPS connectivity to api.deepseek.com.',
          retryable: true,
          cause: err,
        });
      }

      if (!res.ok) throw mapDeepSeekError(res.status, await res.text());
      if (!res.body) {
        throw new BeaconError({
          code: 'DEEPSEEK_EMPTY_STREAM',
          category: 'network',
          message: 'DeepSeek streaming response had no body.',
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

          const parsed = JSON.parse(payload) as DeepSeekResponseBody;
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
        code: 'DEEPSEEK_EMBEDDINGS_UNSUPPORTED',
        category: 'validation',
        message: 'DeepSeek does not provide a native embeddings endpoint.',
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
          headers: { Authorization: `Bearer ${apiKey}` },
          signal,
        });
        const latencyMs = Date.now() - started;
        if (!res.ok) {
          const err = mapDeepSeekError(res.status, await res.text());
          return { ok: false, latencyMs, message: `${err.message} (${err.fixHint})` };
        }
        return { ok: true, latencyMs, message: 'DeepSeek API key verified.' };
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

export const deepseekProvider = createDeepSeekProvider();

export const deepseekCredentialType: CredentialTypeDefinition = {
  type: 'deepseek_api_key',
  displayName: 'DeepSeek API Key',
  description: 'API key from platform.deepseek.com.',
  fields: [
    {
      name: 'apiKey',
      label: 'API Key',
      type: 'secret',
      required: true,
      placeholder: 'sk-...',
      helpText: 'Stored envelope-encrypted at rest and never returned to the browser.',
    },
  ],
  async testConnection(secrets, signal) {
    const res = await deepseekProvider.healthCheck(secrets, signal);
    return { ok: res.ok, message: res.message };
  },
};
