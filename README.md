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

## Included Nodes (33)

- **Triggers**: `Manual Trigger`, `Webhook Trigger` (`POST/GET /api/webhooks/:workflowId`), `Schedule Trigger` (recurring interval runs via the built-in scheduler)
- **HTTP/API**: `HTTP Request` (with SSRF private-IP protection)
- **LLM**: `LLM Chat` (streaming, token/cost accounting, custom model override, server-side policy check)
- **Logic/Flow**: `IF Condition` (`true`/`false` branch), `Switch Router` (`case1`/`case2`/`case3`/`default`), `For Each (Loop)` (`maxIterations` guard), `Merge Branches`, `Wait / Delay` (cancellable)
- **Data Transform**: `JSON Transform`, `Parse JSON` (Markdown fence stripping, strict/soft errors), `Edit Fields (Set)`, `Filter Items`, `Dedupe Items` (key fields, case-insensitive, first/last keep), `Sort Items`, `Aggregate Items`, `Join Items` (item templates and separators), `Split Out`, `Date & Time`, `Regex Extract`, `CSV Parse / Generate`
- **Database**: `Data Store (JSON)` (get/set/delete/list keys in sandboxed `BREEFER_FILES_DIR/kv/<namespace>.json` namespaces for workflow state and deduplication)
- **Messaging**: `Slack Message`, `Discord Webhook`, `Telegram Message`, `ntfy Publish` (all via write-only credentials where required)
- **Files**: `Read File`, `Write File` (sandboxed to `BREEFER_FILES_DIR`, path traversal blocked)
- **Utility**: `Hash & Encode` (SHA/HMAC/Base64/hex/URL/UUID), `Compose Text` (plain-text report/message templates), `URL Builder & Parser` (encoded query params and URL components), `Code (JS)` (timeout-bounded `node:vm` transform)
- **Custom**: create your own JavaScript nodes in the **Custom Nodes** tab (no restart or rebuild required)

Open the **Node Library** screen to search and filter every built-in and custom node, inspect ports, parameter schemas, credentials, and examples, copy JSON/type definitions, and insert nodes straight into the active workflow. See the generated [Node Catalog](./docs/node-catalog.md) for full parameter tables.

## Key Capabilities

- Node Library & data toolkit: searchable catalog screen with schema details and one-click insert, plus array/CSV/JSON/regex/date/crypto transformations, deduplication, text templating, URL tools, sandboxed JSON state storage, and Slack, Discord, Telegram, and ntfy integrations
- Visual node canvas: drag-and-drop, zoom/pan, snap-to-grid, multi-port branching, minimap, undo/redo, copy/paste, `Ctrl+K` command palette
- Execution engine: retries with exponential backoff, per-node timeouts, `AbortSignal` cancellation, deterministic `dry_run`, replay from any node
- Workflow-as-code: YAML export & import (`/api/workflows/:id/export`, `/api/workflows/import`)
- n8n workflow import: paste/upload an n8n JSON export and convert nodes, branches, and connections automatically (`POST /api/workflows/import-n8n`) with a detailed warnings report
- Custom JavaScript nodes: define node IDs, ports, typed parameter forms, credential bindings, and async code in the UI or API; stored in SQLite and registered live without rebuilding
- Scheduled workflows: `Schedule Trigger` nodes are executed automatically by the server scheduler (disable with `BREEFER_SCHEDULER_ENABLED=false`)
- MCP control server: 32 tools plus `breefer://` resources for AI agents/clients, returning JSON text + `structuredContent`
- Discover gallery: one-click workflow templates (15 runnable starters spanning day-to-day briefings, lead cleanup, timesheet rollups, JSON webhook cleanup, backup state tracking, CSV scorecards, API cleanup, and notification routing), plus a built-in MCP connect hub with copy-ready configs for Claude Desktop, Cursor, and Codex
- Customizable UI studio: “Harbor Watch” — deep tidepool-ink dark theme with antique lamp-brass accents, mist-paper light theme, and muted field-atlas category pigments; self-hosted Inter + JetBrains Mono, compact 4px spacing system, six natural-pigment accent presets (Beacon brass, Sea glass, Heather, Clay, Harbor, Moss) plus a custom color picker, canvas patterns (dots/grid/blueprint/plain), node shape styles, density, text size, and reduced-motion toggle saved per browser
- Navigation & dashboards: sidebar navigation with grouped sections, real-data Overview command center (primary KPIs, workspace signals, recent executions, spend/model mix, system health with memory meter, live workspace-readiness checklist, provider access bars), Provider & model management (including local Ollama/LM Studio/vLLM setup), Policy simulator, Run history inspector, Administration/backup-restore screen, and MCP server management screen
- Keyboard-first command palette: `Ctrl/Cmd+K` opens a grouped, filterable palette (actions, navigation, node catalog) with arrow-key/Home/End navigation, `Enter` to run, `Esc` to close, and result counts
- Canvas craft: category-colored node cards with SVG icons, drag-and-drop from the palette, drag-to-connect ports, fit-to-view, auto-arrange, clickable minimap, searchable/collapsible node groups, branch labels on conditional edges, live per-node execution states, and cancel active run
- Version diff & rollback: automatic version snapshots with visual JSON diffing
- Cost & latency analytics: live token and USD aggregations per workflow and per model
- Envelope-encrypted credentials: AES-256-GCM per-credential DEK wrapped by `BREEFER_MASTER_KEY`, write-only API, automatic log/history redaction
- Model policy engine: declarative `config/model-policy.yaml` + UI editor + server-side simulator + server-side enforcement + audit log
- Portable backup & restore: JSON snapshot of workflows, custom nodes, and model policy via `/api/admin/backup` and `/api/admin/restore` (credentials stay encrypted in SQLite)
- Lightweight self-hosting: single Node process serves API + built UI (`pnpm start`) with SQLite + scheduler; systemd unit tuned for 512 MB–1 GB VPS hosts; web bundle performance budget enforced in CI
- Observability: structured JSON logs with correlation IDs and Prometheus `/api/metrics`
- Internationalization: ICU MessageFormat (`locales/en.json`, `locales/ar.json` with RTL), a runtime `locales/languages.json` manifest, lazy loading for additional Crowdin locales, an in-app language selector, and an approved-only Crowdin PR sync workflow validated by `pnpm i18n:check`
- Themes: designed Harbor-ink Dark (default) & Mist-paper Light modes with muted, non-neon status and category palettes; contrast and hue separation enforced by `pnpm palette:check` across both themes and all accent presets; no CDN or telemetry calls

## Quick Start

### Local Development

Requirements: Node.js >= 22, pnpm >= 10. Everything runs locally with SQLite — **no Vercel, Supabase, or cloud database/account is required** (the project has zero cloud-platform dependencies).

```bash
pnpm setup        # cross-platform: creates data/ and .env with random BREEFER_MASTER_KEY
pnpm install
pnpm dev          # starts API (http://localhost:4000) + Web UI (http://localhost:5173)
```

MCP control server (32 tools + resources, for Claude Desktop, Antigravity, Codex, Cursor):

```bash
pnpm build
pnpm mcp
```

See [MCP Setup Guide](./docs/guides/mcp-setup.md) and [Self-Hosting Guide](./docs/guides/self-hosting.md).

Starts:

- Web UI: `http://localhost:5173`
- API Server: `http://localhost:4000` (`/api/health`, `/api/metrics`)

### Production Build (Local, Single Process)

```bash
pnpm build
pnpm start       # UI + API on http://localhost:4000 (server serves packages/web/dist)
```

For a 512 MB – 1 GB VPS, see the systemd unit in [`deploy/breefer-beacon.service`](./deploy/breefer-beacon.service) and the [Self-Hosting Guide](./docs/guides/self-hosting.md).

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
pnpm i18n:check
pnpm palette:check
pnpm format:check
pnpm build
pnpm budget
pnpm test
pnpm docs:catalog
```

`pnpm budget` fails CI if the web bundle exceeds its gzip/asset/font budgets or references an external CDN/telemetry host.

## Documentation

- [Architecture Overview](./ARCHITECTURE.md)
- [Contributor Guide](./CONTRIBUTING.md)
- [Security Policy](./SECURITY.md)
- [Changelog](./CHANGELOG.md)
- [Add a Node in 15 Minutes](./docs/tutorials/add-node-in-15-minutes.md)
- [Add a Provider in 15 Minutes](./docs/tutorials/add-provider-in-15-minutes.md)
- [Custom JavaScript Nodes Guide](./docs/guides/custom-nodes.md)
- [UI Customization & Discover Guide](./docs/guides/ui-customization.md)
- [Design System & UI Craft Guide](./docs/guides/design-system.md)
- [n8n Workflow Import Guide](./docs/guides/n8n-import.md)
- [Generated Node Catalog](./docs/node-catalog.md)
- [Localization & Crowdin Guide](./locales/README.md)

## License

Apache License 2.0 — see [LICENSE](./LICENSE).
