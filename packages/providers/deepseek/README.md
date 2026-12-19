# `@breefer/provider-deepseek`

DeepSeek LLM provider adapter (`https://api.deepseek.com/v1`) implementing the `@breefer/sdk` `LLMProviderAdapter` contract.

## Features

- Supports `deepseek-chat` and `deepseek-reasoner` with context limits and USD pricing metadata.
- Full `generate`, `stream` (SSE), `countTokens`, and `healthCheck`.
- Normalizes HTTP errors into `@breefer/core` `BeaconError` categories.
