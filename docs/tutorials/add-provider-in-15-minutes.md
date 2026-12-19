# Add an LLM Provider in 15 Minutes

This guide walks through adding a new LLM provider (for example, DeepSeek or an OpenAI-compatible endpoint) in `packages/providers/<name>/` without modifying `@breefer/core` or `@breefer/engine`.

## 1. Create the Provider Package

Create `packages/providers/deepseek/package.json` depending on `@breefer/core` and `@breefer/sdk`.

## 2. Implement `LLMProviderAdapter`

Every adapter implements transport and mapping only — retries live in `@breefer/engine`.

```ts
import { BeaconError } from '@breefer/core';
import type { CredentialTypeDefinition, LLMProviderAdapter } from '@breefer/sdk';

export const deepseekProvider: LLMProviderAdapter = {
  id: 'deepseek',
  name: 'DeepSeek',
  credentialType: 'deepseek_api_key',
  models: [
    {
      id: 'deepseek-chat',
      displayName: 'DeepSeek Chat',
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
  ],
  async generate(req) {
    // Call POST https://api.deepseek.com/chat/completions with Authorization: Bearer <apiKey>
    // Map HTTP 401 -> category: 'auth', 429 -> category: 'rate_limit' (retryable: true), etc.
    throw new BeaconError({
      code: 'NOT_IMPLEMENTED',
      category: 'unknown',
      message: 'Implement transport call here.',
      fixHint: 'Complete fetch() mapping.',
    });
  },
  async *stream(req) {
    /* SSE chunk parser */
  },
  async embed(req) {
    /* embeddings endpoint */
  },
  async countTokens(text) {
    return Math.ceil(text.length / 4);
  },
  async healthCheck(credentials, signal) {
    return { ok: Boolean(credentials['apiKey']), latencyMs: 0, message: 'OK' };
  },
};

export const deepseekCredentialType: CredentialTypeDefinition = {
  type: 'deepseek_api_key',
  displayName: 'DeepSeek API Key',
  description: 'API key for DeepSeek.',
  fields: [{ name: 'apiKey', label: 'API Key', type: 'secret', required: true }],
  async testConnection(secrets, signal) {
    const res = await deepseekProvider.healthCheck(secrets, signal);
    return { ok: res.ok, message: res.message };
  },
};
```

## 3. Register the Provider

In `packages/server/src/bootstrap.ts`:

```ts
providerRegistry.register(deepseekProvider);
credentialRegistry.register(deepseekCredentialType);
```

## 4. Configure Workspace Policy

Add allow/deny rules in `config/model-policy.yaml` if needed, then run `pnpm test`.
