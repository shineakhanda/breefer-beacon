# `@breefer/provider-gemini`

Google Gemini LLM provider adapter implementing the `@breefer/sdk` `LLMProviderAdapter` contract.

## Features

- `generate`, `stream` (SSE token streaming), `embed`, `countTokens`, and `healthCheck`.
- Model metadata with context limits, capability flags, and USD per-1M-token pricing.
- Normalizes HTTP/API errors into Breefer Beacon's shared error taxonomy (`auth`, `rate_limit`, `context_length`, `content_policy`, `network`, `unknown`).
- Passes credentials exclusively via the `x-goog-api-key` header (never in URL query parameters).

## Usage

```ts
import { createGeminiProvider, geminiCredentialType } from '@breefer/provider-gemini';

const gemini = createGeminiProvider();
providerRegistry.register(gemini);
credentialRegistry.register(geminiCredentialType);
```
