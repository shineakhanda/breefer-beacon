# Changelog

All notable changes to Breefer Beacon will be documented in this file.

## [0.1.0] - 2026-12-20

### Added

- Monorepo architecture: `@breefer/core`, `@breefer/sdk`, `@breefer/engine`, `@breefer/server`, `@breefer/web`
- 5 LLM providers: Gemini, Anthropic Claude, DeepSeek, OpenRouter, OpenAI-Compatible (Ollama/vLLM/OpenAI)
- 9 workflow nodes: `manualTrigger`, `webhookTrigger`, `httpRequest` (SSRF protected), `llmChat` (streaming + custom model override), `ifCondition`, `switchRouter`, `jsonTransform`, `delayWait`, `codeEval`
- Inbound webhook trigger endpoint (`POST`/`GET /api/webhooks/:workflowId`)
- Multi-port branching UI on `WorkflowCanvas`
- AES-256-GCM envelope-encrypted secret store with write-only API and secret redaction
- Declarative YAML model policy engine (`config/model-policy.yaml`) with UI editor and audit log
- Workflow version history with visual diff and rollback, YAML import/export, replay from any node, and live cost/latency analytics
- ICU i18n (`en`, `ar` RTL) with Crowdin sync workflow and Light/Dark themes
- Single-command `pnpm dev` and `pnpm start` launcher (`scripts/run-all.mjs`)
- Docker Compose packaging, GitHub CI workflow, issue/PR templates, ADRs, and 15-minute tutorials
