# `@breefer/provider-claude`

Anthropic Claude LLM provider adapter (`https://api.anthropic.com/v1`) implementing the `@breefer/sdk` `LLMProviderAdapter` contract.

## Features

- Supports `claude-sonnet-4-20250514`, `claude-3-7-sonnet-20250219`, and `claude-3-5-haiku-20241022` with context limits and USD pricing metadata.
- Full `generate`, `stream` (Anthropic SSE `content_block_delta` / `message_delta`), `countTokens`, and `healthCheck`.
- Normalizes Anthropic HTTP/API errors into `@breefer/core` `BeaconError` categories.
- Sends credentials exclusively via the `x-api-key` header.
