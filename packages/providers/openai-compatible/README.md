# `@breefer/provider-openai-compatible`

Generic OpenAI-compatible LLM provider adapter for self-hosted runtimes (Ollama, vLLM, LM Studio, LiteLLM) and third-party OpenAI-compatible APIs.

## Features

- Configurable `baseUrl` per credential (defaults to `https://api.openai.com/v1`).
- Optional `apiKey` (supports unauthenticated local endpoints such as `http://localhost:11434/v1`).
- Full `generate`, `stream` (SSE), `embed`, `countTokens`, and `healthCheck` support.
- Normalizes HTTP errors into `@breefer/core` `BeaconError` categories.

## Usage

Create an `openai_compatible_api` credential in **Credentials** with your endpoint `baseUrl` (e.g., `http://localhost:11434/v1` for Ollama) and optional `apiKey`, then select **OpenAI-Compatible** in an LLM Chat node.
