# UI Customization, Navigation & Operations Guide

Breefer Beacon ships a compact self-hosted developer-tool interface (charcoal dark theme with warm amber accents, plus a full light theme) using self-hosted Inter and JetBrains Mono. No CDN or telemetry calls are made at runtime.

## Navigation

The left sidebar groups the workspace into three sections:

- **Workspace**: Overview, Workflows (editor), Node Library, Run History, Cost & Latency (analytics), Templates
- **AI & Models**: Providers, Model Policy, Credentials
- **Platform**: Custom Nodes, MCP Server, System

The top bar shows the current screen, live API status, command palette (`Ctrl+K`), language selector, theme toggle, and Appearance settings. On narrow screens the sidebar becomes a slide-over drawer opened from the menu button; the Workflows editor hides secondary panels at smaller breakpoints.

## Screens

- **Overview**: real workflow/run/credential/custom-node counts, sampled tokens and cost, recent executions, spend by workflow, model mix, system health (API, version, uptime, memory, SQLite size, scheduler), workspace readiness, and provider status from live API data.
- **Workflows editor**: searchable node palette, drag-to-connect canvas, inspector, live debugger with per-node runtime states (running/completed/failed), branch/port labels on connections, execution stream, cancel active run, and replay from node.
- **Node Library**: searchable/filterable catalog of all built-in and custom nodes with category counts, full detail pane (ports, parameter schemas/defaults, credentials, examples), copy node type/JSON, and one-click insert into the active workflow (creates a new workflow when none is active). Keyboard shortcuts: `/` focuses search, arrow keys browse the filtered list, `Enter` inserts the selected node, and `Esc` clears the search.
- **Run History**: server-paginated runs with status/workflow filters, sticky run inspector, node timeline, input/output inspection, replay, and cancellation for active runs.
- **Cost & Latency**: real token/cost/latency aggregations per workflow and per model with bar breakdowns and tables.
- **Templates**: 9 one-click runnable workflow templates (AI digests, webhook routing, CSV scorecards, API cleanup, ntfy alerts, and more) and MCP client configs.
- **Providers & models**: provider cards with model access status, quick model allow/block (saved through the model policy API), credential tests, and a local-provider setup form with presets for Ollama (`http://localhost:11434/v1`), LM Studio, and vLLM.
- **Model Policy**: declarative allow/deny rule editor, audit log pagination, and a server-evaluated policy simulator that can test the current unsaved draft via `POST /api/policies/models/simulate`. Enforcement remains server-side.
- **Credentials**: write-only encrypted credential form and stored-secret list with masked previews, connection tests, and delete.
- **Custom Nodes**: JavaScript node editor, test runner, and registry.
- **MCP Server**: server entry status, protocol/transport summary, tool and resource lists, copy/download configs for Claude Desktop, Cursor, and Codex.
- **System**: runtime health details, memory/SQLite/scheduler stats, portable JSON backup download and restore with a preview/confirmation step, plus quick links.

## Appearance Studio

Open the gear button in the top bar to customize the interface. Settings apply live and persist in `localStorage` (`breefer.ui`):

| Setting           | Options                                                                        |
| ----------------- | ------------------------------------------------------------------------------ |
| Theme mode        | Dark (charcoal, default) or Light                                              |
| Accent color      | Beacon (warm amber), Teal, Violet, Rose, Ocean, Lime, or a custom color picker |
| Canvas pattern    | Dots, Grid, Blueprint, Plain                                                   |
| Node shape        | Rounded, Soft (default), Sharp                                                 |
| Interface density | Compact (default) or Cozy                                                      |
| Text size         | Small, Medium, Large                                                           |
| Motion            | Enable or reduce motion                                                        |

The design uses 4px spacing increments, compact 24–32px controls, subtle 1px borders, flat surfaces, and no gradients or glass effects.

## Canvas Workflow

- **Drag and drop** nodes from the left palette onto the canvas, or click a node to add it.
- **Connect ports** by dragging an output port to a target input port, or click an output port then click a target input port.
- **Search** workflows and nodes from the sidebar search fields; palette categories are collapsible.
- **Fit view**, **Auto-arrange**, zoom controls, minimap, and snap-to-grid are in the canvas control strip.
- **Minimap**: click to reposition; the accent rectangle shows the visible viewport.
- **Conditional branches**: multi-port nodes show port labels; edges display their source branch name (`true`, `false`, `case1`, etc.).
- **Node states**: during a run, nodes show live running/completed/failed indicators and durations driven by execution SSE events.
- Selected edges show an arrow marker and wide click target; press `Delete` to remove the selected edge.
- `Escape` closes dialogs; modals are keyboard accessible and focus-visible styling is applied across controls.

## Keyboard Shortcuts

| Shortcut                       | Action                                                       |
| ------------------------------ | ------------------------------------------------------------ |
| `Ctrl+K` / `Cmd+K`             | Open command palette (workflow actions + navigation + nodes) |
| `Ctrl+Z` / `Cmd+Z`             | Undo (editor)                                                |
| `Ctrl+Shift+Z` / `Cmd+Shift+Z` | Redo (editor)                                                |
| `Ctrl+C` / `Ctrl+V`            | Copy and paste the selected node (editor)                    |
| `Delete` / `Backspace`         | Remove the selected node or edge (editor)                    |
| `Escape`                       | Close dialogs and command palette                            |

## Localization & RTL

All UI strings are localized in `locales/en.json` and `locales/ar.json`. Switching to Arabic sets `dir="rtl"` and flips layout using CSS logical properties (sidebar, borders, offsets, and controls).

## API Reference

| Method | Path                            | Purpose                                                    |
| ------ | ------------------------------- | ---------------------------------------------------------- |
| `GET`  | `/api/templates`                | List workflow templates with steps and counts              |
| `POST` | `/api/templates/:id/create`     | Create a saved workflow from a template                    |
| `POST` | `/api/policies/models/simulate` | Server-evaluated policy simulation (saved or draft policy) |
| `GET`  | `/api/admin/system`             | Runtime, memory, storage, scheduler, and counts health     |
| `GET`  | `/api/admin/mcp`                | MCP protocol, entry status, tools, and resources metadata  |
| `GET`  | `/api/admin/backup`             | Download portable JSON backup (no credentials)             |
| `POST` | `/api/admin/restore`            | Merge workflows/custom nodes and policy from a backup      |
