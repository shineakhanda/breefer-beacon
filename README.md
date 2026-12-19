# Breefer Beacon

An open-source, self-hosted, node-based workflow automation platform with first-class multi-LLM orchestration, declarative model policies, and a clean TypeScript monorepo.

## Included Providers (5)

| Provider ID         | Adapter Package                       | Auth / Endpoint                                                                 |
| ------------------- | ------------------------------------- | ------------------------------------------------------------------------------- |
| `gemini`            | `@breefer/provider-gemini`            | Google Gemini API key (`x-goog-api-key`)                                        |
| `claude`            | `@breefer/provider-claude`            | Anthropic API key (`x-api-key`)                                                 |
| `deepseek`          | `@breefer/provider-deepseek`          | DeepSeek API key (`Authorization: Bearer`)                                      |
| `openrouter`        | `@breefer/provider-openrouter`        | OpenRouter API key (routes Claude, GPT, DeepSeek, Gemini, Llama)                |
| `openai_compatible` | `@breefer/provider-openai-compatible` | Custom `baseUrl` + optional `apiKey` (Ollama, vLLM, LM Studio, LiteLLM, OpenAI) |

## Included Nodes (9)

- **Triggers**: `Manual Trigger`, `Webhook Trigger` (`POST/GET /api/webhooks/:workflowId`)
- **HTTP/API**: `HTTP Request` (with SSRF private-IP protection)
- **LLM**: `LLM Chat` (streaming, token/cost accounting, custom model override, server-side policy check)
- **Logic/Flow**: `IF Condition` (`true`/`false` branch), `Switch Router` (`case1`/`case2`/`case3`/`default`), `Wait / Delay` (cancellable)
- **Data Transform**: `JSON Transform` (`{{input.*}}` mapping)
- **Utility**: `Code (JS)` (timeout-bounded `node:vm` transform)

See the generated [Node Catalog](./docs/node-catalog.md) for full parameter tables.

## Key Capabilities

- Visual node canvas: drag-and-drop, zoom/pan, snap-to-grid, multi-port branching, minimap, undo/redo, copy/paste, `Ctrl+K` command palette
- Execution engine: retries with exponential backoff, per-node timeouts, `AbortSignal` cancellation, deterministic `dry_run`, replay from any node
- Workflow-as-code: YAML export & import (`/api/workflows/:id/export`, `/api/workflows/import`)
- Version diff & rollback: automatic version snapshots with visual JSON diffing
- Cost & latency analytics: live token and USD aggregations per workflow and per model
- Envelope-encrypted credentials: AES-256-GCM per-credential DEK wrapped by `BREEFER_MASTER_KEY`, write-only API, automatic log/history redaction
- Model policy engine: declarative `config/model-policy.yaml` + UI editor + server-side enforcement + audit log
- Observability: structured JSON logs with correlation IDs and Prometheus `/api/metrics`
- Internationalization: ICU MessageFormat (`locales/en.json`, `locales/ar.json` with RTL support) and Crowdin sync workflow
- Themes: designed Light & Dark modes

## Quick Start

### Local Development

Requirements: Node.js >= 22, pnpm >= 10.

```bash
cp .env.example .env
pnpm install
pnpm dev
```

Starts:

- Web UI: `http://localhost:5173`
- API Server: `http://localhost:4000` (`/api/health`, `/api/metrics`)

### Production Build (Local)

```bash
pnpm build
pnpm start
```

### Docker Compose

```bash
cp .env.example .env
docker compose up --build
```

- Web UI: `http://localhost:8080`
- API Server: `http://localhost:4000`

## Verification

```bash
pnpm typecheck
pnpm lint
pnpm format:check
pnpm build
pnpm test
pnpm docs:catalog
```

## Documentation

- [Architecture Overview](./ARCHITECTURE.md)
- [Contributor Guide](./CONTRIBUTING.md)
- [Security Policy](./SECURITY.md)
- [Changelog](./CHANGELOG.md)
- [Add a Node in 15 Minutes](./docs/tutorials/add-node-in-15-minutes.md)
- [Add a Provider in 15 Minutes](./docs/tutorials/add-provider-in-15-minutes.md)
- [Generated Node Catalog](./docs/node-catalog.md)
- [Localization & Crowdin Guide](./locales/README.md)

## License

Apache License 2.0 — see [LICENSE](./LICENSE).
