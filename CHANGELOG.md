# Changelog

All notable changes to Breefer Beacon will be documented in this file.

## [Unreleased]

### Added

- **6 new built-in nodes (33 total)**:
  - `Dedupe Items` (`breefer.dedupeItems`) in `@breefer/node-array-tools`: removes duplicate items using one or more key fields (or whole-item comparison), case-insensitive matching, first/last retention, and duplicate counts/keys.
  - `Join Items` (`breefer.joinItems`) in `@breefer/node-array-tools`: renders arrays into text blocks with per-item templates (`{{item.field}}`) and escaped `\n`/`\t` separators for digests, messages, and reports.
  - `Parse JSON` (`breefer.parseJson`) in `@breefer/node-json-transform`: parses nested JSON text, unwraps Markdown code fences from LLM responses, and either throws or returns `valid`/`parseError` for branching.
  - `Compose Text` (`breefer.composeText`) in `@breefer/node-text-tools`: renders plain-text reports and messages from `{{input.field}}` templates with configurable output field and trimming.
  - `URL Builder & Parser` (`breefer.urlTools`) in `@breefer/node-text-tools`: builds encoded HTTP(S) URLs with templated/array query parameters, or parses URLs into origin, host, path, hash, and decoded query values.
  - `Data Store (JSON)` (`breefer.dataStore`) in new `@breefer/node-data-store`: per-namespace get/set/delete/list JSON state stored atomically under `BREEFER_FILES_DIR/kv/`, with namespace/key validation and corrupt-store errors.
- **6 new day-to-day workflow templates (15 total)**, all dry-run verified and runnable from Templates: `Morning Briefing` (Join Items → Compose Text → ntfy), `Lead Intake Cleanup` (Dedupe → Filter → Sort → Join → Compose, also covered by a manual-run server test), `JSON Webhook Cleanup` (Parse JSON → Split Out → Dedupe → Filter → Join → Compose), `Daily Backup Tracker` (Data Store read/write state), `API URL Builder`, and `Timesheet Rollup` (CSV → Dedupe → Aggregate → Sort → Join → Compose).
- **Repository hygiene**: `.gitignore` now excludes local agent folders (`.commandcode/`, `.agents/`, `.claude/`, `.codex/`) so private working files are never staged again.
- **Tests & docs**: unit tests for all six new nodes and packages, server integration coverage for the 33-node catalog and lead-cleanup template execution, regenerated `docs/node-catalog.md` (33 nodes), and updated README/UI guide counts and template descriptions. Web async query timeout raised to 15s so lazy-loaded views stay reliable during parallel workspace test runs.

## [0.7.0] - 2026-12-19

### Changed

- **Rebuilt the visual identity as “Harbor Watch”**: replaced the neutral charcoal + neon amber/rainbow palette with deep tidepool-ink surfaces, antique lamp-brass accents, a mist-paper light theme, muted sea-glass/crimson/rust/harbor-blue status colors, and ten low-chroma field-atlas category pigments.
- **Muted accent presets**: Beacon brass (default), Sea glass, Heather, Clay, Harbor, and Moss now use controlled chroma with matched dark/light ramps; labels updated in English and Arabic. Custom accent colors mix against the new theme bases and choose dark or light button ink from measured WCAG luminance.
- **Control and overlay color roles**: added `--border-control` (3:1 vs surfaces) for buttons, fields, canvas nodes, modals, color input, and the search trigger; added themed `--overlay-backdrop` replacing hard-coded scrims; made swatch rings theme-aware. Canvas edge lines and control borders are now clearly visible without becoming loud.
- **Tests and verification**: added `pnpm palette:check` (202 checks across dark/light themes and all six accent presets covering text/status/category contrast, control boundaries, edge contrast, and 15°+ accent/status hue separation), wired into CI and documented in the README and design-system guide.

### Fixed

- Model Policy simulator now seeds its default provider and model in the same load batch as provider data, eliminating a first-render race when Simulate is clicked immediately.
- Web test setup allows 5 seconds for async queries so lazy-loaded screens remain reliable under parallel CI load.

## [0.6.0] - 2026-12-19

### Added

- **Multi-language runtime architecture**: `locales/languages.json` manifest (source locale, native labels, `dir`) drives the top-bar language selector; English and Arabic stay bundled for instant switching while other Crowdin locale files are emitted to `/locales/<locale>.json` by a Vite locale-assets plugin and fetched on demand (dev server serves the same path), with missing keys falling back to English. RTL is applied per manifest entry, and the browser language is auto-detected on first visit.
- **Crowdin sync fixed and hardened**: workflow now declares `contents: write` + `pull-requests: write`, checks out full history, uses the correct `pull_request_base_branch_name: main`, downloads only approved translations, skips untranslated strings, serializes runs with a concurrency group, and warns instead of failing when secrets are absent. `crowdin.yml` maps to `/locales/%locale%.json` (avoids regional code collisions) with `update_option: update_as_unapproved`.
- **Localization CI gate**: `pnpm i18n:check` validates the manifest, file presence, JSON shape, unknown keys, and ICU placeholder parity; CI runs it after lint.
- **Overview command center redesign**: four primary KPI cards, compact workspace signals, clickable recent-execution rows, system health with a live memory usage meter and status badge, a workspace-readiness checklist with progress bar and per-item navigation, and provider model-access bars.
- **Keyboard-first command palette**: grouped Actions / Go to / Add node results, fuzzy-style filtering across labels/meta/IDs, arrow/Home/End navigation, `Enter` execution, `Esc`, ARIA combobox/listbox wiring, result count, and footer key hints.
- **UI polish**: sidebar active accent rail and pill count badges, real API version from `/api/health`, field-styled top-bar search trigger, layout-preserving skeleton loading for Overview, Templates, and Node Library, hover-only polish styles, button press-scale gated for reduced motion, theme-switch transition suppression, overscroll containment for overlays, improved light/dark muted-text contrast, and 32px touch targets on coarse pointers.
- **Documentation**: new [Design System & UI Craft Guide](./docs/guides/design-system.md), rewritten [Localization & Crowdin Guide](./locales/README.md) with secrets, permissions, adding languages, ICU rules, and troubleshooting; refreshed UI guide, README, and changelog.

### Changed

- Language handling moved from a hard-coded `en`/`ar` map to the manifest + lazy-loader architecture; `useI18n()` now exposes `languages`, `loadingLocale`, and `sourceLocale` alongside existing helpers.
- Templates now show a skeleton grid while loading and an explanatory empty state when no templates are returned.
- Web test suite expanded to cover manifest-driven language options, overview readiness/memory widgets, keyboard command-palette navigation, and stabilized policy simulator wait.

## [0.5.0] - 2026-12-19

### Added

- **Node Library screen**: lazy-loaded catalog of every built-in and custom node with instant search, category chips with counts, and a detail pane showing ports, parameter schemas/defaults, required/optional flags, credential requirements, and examples. Supports keyboard shortcuts (`/` focus search, arrow keys browse, Enter inserts, Esc clears), copying node type/JSON, and inserting the selected node into the active workflow (creating a new workflow when none is active). Added to the sidebar with a live node-count badge and localized in English and Arabic (RTL).
- **15 new built-in nodes** across four new packages:
  - `@breefer/node-array-tools`: `Edit Fields (Set)`, `Filter Items` (all/any conditions, numeric/string/regex/in operators), `Sort Items`, `Aggregate Items` (group by, count, sum, avg, min, max, distinct, first/last, collect), `Split Out`.
  - `@breefer/node-text-tools`: `Date & Time` (now/add/subtract/format with IANA time zones), `Hash & Encode` (SHA-256/512/1, HMAC-SHA256, Base64/hex/URL, UUID), `Regex Extract` (match/all/replace/test with named groups), `CSV Parse / Generate` (quoted fields and embedded newlines).
  - `@breefer/node-notifications`: `Slack Message`, `Discord Webhook`, `Telegram Message`, `ntfy Publish`; added write-only credential types `slack_webhook`, `discord_webhook`, and `telegram_bot` with connection tests.
  - `@breefer/node-file-tools`: `Read File` and `Write File` with UTF-8/Base64 encoding, size limits, append mode, and strict sandboxing inside `BREEFER_FILES_DIR` (absolute paths and traversal rejected).
- **3 new runnable workflow templates** (9 total): `CSV Team Scorecard`, `Operator Alert → ntfy`, and `API Results Cleanup`; all are dry-run verified.
- **Security**: notification webhook URLs remain SSRF-checked (with allowlist support), Telegram tokens are never logged or included in URLs/errors, and file nodes enforce root-confined paths.
- **Tests**: unit suites for all four node packages (15 nodes), server integration coverage for the expanded catalog/credentials and real multi-step execution of the CSV scorecard template, and a web test covering Node Library search, filtering, and insert-into-workflow.
- **Docs**: regenerated `docs/node-catalog.md` (27 nodes), updated README node list/capabilities, self-hosting env table (`BREEFER_FILES_DIR`), UI guide, and this changelog.

### Changed

- Built-in node count increased from 12 to 27; `NodeLibraryView` is lazy-loaded so the entry bundle stays within budget.
- Discover template stat updated to reflect 27 built-in nodes; template gallery now includes data and messaging examples.

## [0.4.0] - 2026-12-19

### Added

- Premium self-hosted interface refresh: charcoal dark theme by default with warm amber accents, full light theme, self-hosted Inter + JetBrains Mono, compact controls, 4px spacing scale, subtle borders, and a reusable design-token/component system with inline SVG icon set.
- Global sidebar navigation with grouped Workspace / AI & Models / Platform sections, topbar with command palette, API status, language selector, theme and appearance controls, plus responsive slide-over sidebar for narrow screens.
- Overview dashboard built from real backend data: workflow/run/credential/custom-node counts, sampled tokens and cost, recent executions, spend by workflow, model mix, system health, workspace readiness, and provider status.
- Providers & models screen: provider/model catalog with access status, model allow/block actions backed by server policy, credential tests, and local OpenAI-compatible setup with Ollama/LM Studio/vLLM presets.
- Model policy governance UI with a server-evaluated policy simulator (`POST /api/policies/models/simulate`) that can evaluate unsaved drafts, workflow-scoped rules, and paginated audit logs.
- Execution history inspector: server-side status/workflow filters and pagination, sticky run inspector, node timeline with input/output inspection, replay from node, and cancellation for active runs.
- Administration screen: runtime/memory/SQLite/scheduler health (`GET /api/admin/system`), MCP metadata (`GET /api/admin/mcp`), portable JSON backup (`GET /api/admin/backup`) and merge-style restore (`POST /api/admin/restore`) without exposing credentials.
- MCP server management screen with entry status, tool/resource lists, and copy/download-ready client configs for Claude Desktop, Cursor, and Codex.
- Editor debugger improvements: live per-node running/completed/failed states from SSE events, branch labels on conditional edges, and cancel active run button.
- Single-process production hosting: the API server serves the built web UI when `BREEFER_WEB_DIST` exists, enabling plain Node/systemd deployments on one port; added `deploy/breefer-beacon.service` tuned for 512 MB–1 GB VPS hosts.
- Performance budget gate: `pnpm budget` checks entry/total JS/CSS gzip sizes, self-hosted font weight, total asset size, and rejects CDN/telemetry references; CI runs it after `pnpm build`.

### Changed

- Lazy-loaded non-default screens and the Appearance modal to keep the initial bundle small; default theme is now dark charcoal.
- Cloud has no involvement: still zero Vercel/Supabase/external DB dependencies; same-origin API requests are now allowed by the CSRF check for single-port hosting.
- Documentation: expanded self-hosting guide with systemd steps and backup/restore details; refreshed UI customization and operations guide; README updated.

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
