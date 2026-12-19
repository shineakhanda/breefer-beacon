# `@breefer/provider-openrouter`

OpenRouter LLM provider adapter for Breefer Beacon (`https://openrouter.ai/api/v1`).

## Features

- Unified access to Claude, OpenAI, DeepSeek, Gemini, and Llama models via OpenRouter.
- Sends `HTTP-Referer` and `X-Title` attribution headers.
- Full `generate`, `stream` (SSE), `countTokens`, and `healthCheck` (`/auth/key`) support.
- Normalizes OpenRouter error codes (`401`, `402` credit limit, `429` rate limit, `5xx`) into `@breefer/core` `BeaconError`.
