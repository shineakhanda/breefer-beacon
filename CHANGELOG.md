# Changelog

All notable changes to Breefer Beacon will be documented in this file.

## [0.3.0] - 2026-12-19

### Added

- Full UI redesign: warm ink/parchment light theme and deep-navy dark theme, beacon brand mark, pill navigation, live API status indicator, improved canvas nodes with category accents and SVG icons, animated edge markers with wider hit targets, redesigned sidebar, inspector, modals, tables, and execution drawer.
- Appearance & layout studio: six accent presets, canvas patterns (dots/grid/blueprint/plain), node shape styles (rounded/soft/sharp), cozy/compact density, three text sizes, and a reduced-motion toggle — persisted per browser via `localStorage`.
- Discover tab: one-click workflow template gallery (`GET /api/templates`, `POST /api/templates/:id/create`) with six starter templates, plus an MCP connect hub with copy-ready configs for Claude Desktop, Cursor/Antigravity, and Codex CLI.
- Canvas improvements: drag-and-drop nodes from the palette onto the canvas, fit-to-view, auto-arrange graph layout, minimap toggle, zoom percentage readout, collapsible/searchable palette categories, and workflow search.
- New MCP tools `breefer_list_templates` and `breefer_create_workflow_from_template` (32 total).
- Inspector timeout control for node execution budgets.
- UI polish: drag directly from an output port to a target input port with a live connecting curve, clickable minimap with viewport rectangle, custom accent color picker with derived hover/subtle/contrast colors, live preview follows the selected canvas pattern, Escape closes modals, selected-edge delete hint, and localized labels throughout.
- Documentation: explicit local-first guarantee (no Vercel, Supabase, or cloud database dependencies).

## [0.2.0] - 2026-12-19

### Added

- Custom JavaScript node system: create/update/delete/test custom nodes via `/api/custom-nodes` or the new **Custom Nodes** UI tab; persisted in SQLite, registered live in the node palette, with typed parameter forms, credential bindings, SSRF-protected `helpers.fetch`, `helpers.interpolate`, `helpers.sleep`, and timeout/cancellation handling.
- n8n workflow import: `POST /api/workflows/import-n8n` and automatic detection in `/api/workflows/import`; maps common n8n nodes (manual/webhook/schedule triggers, HTTP Request, Set, IF, Switch, Merge, Wait, Code, splitInBatches/Loop, OpenAI/Anthropic/Gemini/Ollama chat nodes) plus connections, branch ports, expressions, and reports conversion warnings/stats.
- New `breefer.scheduleTrigger` node and server-side `WorkflowScheduler` for recurring workflow runs (`BREEFER_SCHEDULER_ENABLED=false` to disable).
- Expanded MCP server from 16 to 30 tools: n8n import, custom node CRUD/test, workflow delete/versions/rollback, audit logs, credential types, model policy updates, run cancellation; all tool results now include `structuredContent`, plus `resources/list`, `resources/templates/list`, and `resources/read` for `breefer://` resources.
- Custom Nodes tab in the web UI with code editor, ports/parameters JSON editors, test runner, and node list; import button now accepts YAML, JSON, and n8n exports and displays import warnings.

### Changed

- `NodeRegistry` now supports `replace()` and `unregister()` for live custom-node updates.
- `NodeDefinition` supports an optional `custom` flag surfaced in `GET /api/catalog/nodes`.
- Audit log event types extended with workflow import and custom node lifecycle events.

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
