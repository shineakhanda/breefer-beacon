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

export const GEMINI_MODELS: readonly LLMModelInfo[] = [
  {
    id: 'gemini-2.5-flash',
    displayName: 'Gemini 2.5 Flash',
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
    id: 'gemini-2.5-pro',
    displayName: 'Gemini 2.5 Pro',
    contextWindow: 1_048_576,
    maxOutputTokens: 65_536,
    inputCostPer1MTokensUsd: 1.25,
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
    id: 'gemini-1.0-pro',
    displayName: 'Gemini 1.0 Pro (Legacy)',
    contextWindow: 32_768,
    maxOutputTokens: 8_192,
    inputCostPer1MTokensUsd: 0.5,
    outputCostPer1MTokensUsd: 1.5,
    capabilities: {
      tools: false,
      vision: false,
      jsonMode: false,
      streaming: true,
      embeddings: false,
    },
  },
  {
    id: 'text-embedding-004',
    displayName: 'Text Embedding 004',
    contextWindow: 2_048,
    maxOutputTokens: 0,
    inputCostPer1MTokensUsd: 0.025,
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

interface GeminiCandidate {
  content?: { parts?: Array<{ text?: string }> };
  finishReason?: string;
}

interface GeminiResponseBody {
  candidates?: GeminiCandidate[];
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
    totalTokenCount?: number;
  };
  promptFeedback?: {
    blockReason?: string;
  };
  error?: {
    code?: number;
    message?: string;
    status?: string;
  };
}

function mapGeminiHttpError(status: number, bodyText: string): BeaconError {
  let message = `Gemini API returned HTTP ${status}`;
  let apiStatus = '';
  try {
    const parsed = JSON.parse(bodyText) as GeminiResponseBody;
    if (parsed.error?.message) {
      message = parsed.error.message;
    }
    if (parsed.error?.status) {
      apiStatus = parsed.error.status;
    }
  } catch {
    if (bodyText.trim().length > 0) {
      message = bodyText.slice(0, 300);
    }
  }

  const lower = `${message} ${apiStatus}`.toLowerCase();
  let category: ErrorCategory = 'unknown';
  let retryable = false;
  let fixHint = 'Verify your Gemini request parameters and try again.';

  if (status === 401 || status === 403 || lower.includes('api key')) {
    category = 'auth';
    fixHint = 'Verify your Gemini API key in Settings -> Credentials.';
  } else if (status === 429 || lower.includes('quota') || lower.includes('rate')) {
    category = 'rate_limit';
    retryable = true;
    fixHint = 'Rate limit reached. Enable retries on this node or switch to a higher-quota model.';
  } else if (
    lower.includes('context') ||
    lower.includes('token limit') ||
    lower.includes('too long')
  ) {
    category = 'context_length';
    fixHint = 'Reduce prompt length or select a model with a larger context window.';
  } else if (lower.includes('safety') || lower.includes('blocked') || lower.includes('policy')) {
    category = 'content_policy';
    fixHint = 'Adjust prompt content to comply with Gemini safety policies.';
  } else if (status >= 500) {
    category = 'network';
    retryable = true;
    fixHint = 'Upstream Gemini service returned a server error. Retry the workflow.';
  }

  return new BeaconError({
    code: `GEMINI_HTTP_${status}`,
    category,
    message,
    fixHint,
    retryable,
    details: { status, apiStatus },
  });
}

function extractUsage(body: GeminiResponseBody): TokenUsage {
  const inputTokens = body.usageMetadata?.promptTokenCount ?? 0;
  const outputTokens = body.usageMetadata?.candidatesTokenCount ?? 0;
  const totalTokens = body.usageMetadata?.totalTokenCount ?? inputTokens + outputTokens;
  return { inputTokens, outputTokens, totalTokens };
}

function buildGeminiPayload(request: LLMGenerateRequest): Record<string, unknown> {
  const systemMessages = request.messages.filter((m) => m.role === 'system');
  const chatMessages = request.messages.filter((m) => m.role !== 'system');

  const payload: Record<string, unknown> = {
    contents: chatMessages.map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }],
    })),
    generationConfig: {
      ...(request.temperature !== undefined ? { temperature: request.temperature } : {}),
      ...(request.maxTokens !== undefined ? { maxOutputTokens: request.maxTokens } : {}),
      ...(request.jsonMode ? { responseMimeType: 'application/json' } : {}),
    },
  };

  if (systemMessages.length > 0) {
    payload['systemInstruction'] = {
      parts: [{ text: systemMessages.map((m) => m.content).join('\n\n') }],
    };
  }

  return payload;
}

function requireApiKey(credentials: Record<string, string>): string {
  const apiKey = credentials['apiKey']?.trim();
  if (!apiKey) {
    throw new BeaconError({
      code: 'GEMINI_MISSING_API_KEY',
      category: 'auth',
      message: 'Missing Gemini API key in credential.',
      fixHint: 'Add a valid Gemini API key in Settings -> Credentials and attach it to this node.',
    });
  }
  return apiKey;
}

export interface GeminiProviderOptions {
  baseUrl?: string;
  fetchImpl?: typeof fetch;
}

export function createGeminiProvider(options: GeminiProviderOptions = {}): LLMProviderAdapter {
  const baseUrl = (options.baseUrl ?? 'https://generativelanguage.googleapis.com/v1beta').replace(
    /\/+$/,
    '',
  );
  const fetchFn = options.fetchImpl ?? fetch;

  return {
    id: 'gemini',
    name: 'Google Gemini',
    credentialType: 'gemini_api_key',
    models: GEMINI_MODELS,

    async generate(request: LLMGenerateRequest): Promise<LLMGenerateResponse> {
      const apiKey = requireApiKey(request.credentials);
      const started = Date.now();
      const url = `${baseUrl}/models/${encodeURIComponent(request.model)}:generateContent`;

      let res: Response;
      try {
        res = await fetchFn(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          body: JSON.stringify(buildGeminiPayload(request)),
          signal: request.signal,
        });
      } catch (err) {
        throw new BeaconError({
          code: 'GEMINI_NETWORK_ERROR',
          category: 'network',
          message: `Failed to reach Gemini API: ${err instanceof Error ? err.message : 'network error'}`,
          fixHint: 'Check outbound HTTPS connectivity to generativelanguage.googleapis.com.',
          retryable: true,
          cause: err,
        });
      }

      const rawText = await res.text();
      if (!res.ok) {
        throw mapGeminiHttpError(res.status, rawText);
      }

      const body = JSON.parse(rawText) as GeminiResponseBody;
      if (body.promptFeedback?.blockReason) {
        throw new BeaconError({
          code: 'GEMINI_CONTENT_BLOCKED',
          category: 'content_policy',
          message: `Prompt blocked by Gemini safety policy (${body.promptFeedback.blockReason}).`,
          fixHint: 'Modify the prompt text to comply with Gemini safety policies.',
        });
      }

      const candidate = body.candidates?.[0];
      const text = (candidate?.content?.parts ?? []).map((p) => p.text ?? '').join('');

      return {
        text,
        model: request.model,
        finishReason: candidate?.finishReason ?? 'STOP',
        usage: extractUsage(body),
        latencyMs: Date.now() - started,
      };
    },

    async *stream(request: LLMGenerateRequest): AsyncIterable<LLMStreamChunk> {
      const apiKey = requireApiKey(request.credentials);
      const url = `${baseUrl}/models/${encodeURIComponent(request.model)}:streamGenerateContent?alt=sse`;

      let res: Response;
      try {
        res = await fetchFn(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          body: JSON.stringify(buildGeminiPayload(request)),
          signal: request.signal,
        });
      } catch (err) {
        throw new BeaconError({
          code: 'GEMINI_NETWORK_ERROR',
          category: 'network',
          message: `Failed to connect to Gemini stream: ${err instanceof Error ? err.message : 'network error'}`,
          fixHint: 'Verify network connectivity to generativelanguage.googleapis.com.',
          retryable: true,
          cause: err,
        });
      }

      if (!res.ok) {
        const errText = await res.text();
        throw mapGeminiHttpError(res.status, errText);
      }

      if (!res.body) {
        throw new BeaconError({
          code: 'GEMINI_EMPTY_STREAM',
          category: 'network',
          message: 'Gemini streaming response had no body.',
          fixHint: 'Retry or disable streaming on this node.',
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
        if (chunk.done) {
          break;
        }
        buffer += decoder.decode(chunk.value, { stream: true });
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() ?? '';

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith('data:')) {
            continue;
          }
          const jsonStr = trimmed.slice(5).trim();
          if (!jsonStr || jsonStr === '[DONE]') {
            continue;
          }
          const parsed = JSON.parse(jsonStr) as GeminiResponseBody;
          if (parsed.usageMetadata) {
            lastUsage = extractUsage(parsed);
          }
          const candidate = parsed.candidates?.[0];
          if (candidate?.finishReason) {
            lastFinishReason = candidate.finishReason;
          }
          const delta = (candidate?.content?.parts ?? []).map((p) => p.text ?? '').join('');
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
      const apiKey = requireApiKey(request.credentials);
      const url = `${baseUrl}/models/${encodeURIComponent(request.model)}:batchEmbedContents`;

      const res = await fetchFn(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          requests: request.texts.map((text) => ({
            model: `models/${request.model}`,
            content: { parts: [{ text }] },
          })),
        }),
        signal: request.signal,
      });

      const rawText = await res.text();
      if (!res.ok) {
        throw mapGeminiHttpError(res.status, rawText);
      }

      const body = JSON.parse(rawText) as { embeddings?: Array<{ values: number[] }> };
      const embeddings = (body.embeddings ?? []).map((e) => e.values);
      return {
        embeddings,
        model: request.model,
        usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
      };
    },

    async countTokens(text: string, model: string): Promise<number> {
      // Deterministic offline token estimation fallback (~4 chars/token)
      void model;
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
          headers: { 'x-goog-api-key': apiKey },
          signal,
        });
        const latencyMs = Date.now() - started;
        if (!res.ok) {
          const text = await res.text();
          const err = mapGeminiHttpError(res.status, text);
          return { ok: false, latencyMs, message: `${err.message} (${err.fixHint})` };
        }
        return { ok: true, latencyMs, message: 'Gemini API key verified.' };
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

export const geminiProvider = createGeminiProvider();

export const geminiCredentialType: CredentialTypeDefinition = {
  type: 'gemini_api_key',
  displayName: 'Google Gemini API Key',
  description: 'API key from Google AI Studio or Vertex AI.',
  fields: [
    {
      name: 'apiKey',
      label: 'API Key',
      type: 'secret',
      required: true,
      placeholder: 'AIza...',
      helpText: 'Stored envelope-encrypted at rest and never returned to the browser.',
    },
  ],
  async testConnection(secrets, signal) {
    const res = await geminiProvider.healthCheck(secrets, signal);
    return { ok: res.ok, message: res.message };
  },
};
