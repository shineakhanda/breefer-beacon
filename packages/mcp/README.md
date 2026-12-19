# `@breefer/mcp`

Model Context Protocol (MCP) stdio control server for Breefer Beacon. Compatible with **Claude Desktop**, **Antigravity**, **Codex CLI**, **Cursor**, and any MCP-enabled chatbot or coding agent.

## Configuration

Set `BREEFER_API_URL` (defaults to `http://localhost:4000`).

See [docs/guides/mcp-setup.md](../../docs/guides/mcp-setup.md) for copy-paste client configs.

## Security

- Never exposes raw credentials (`breefer_list_credentials` returns masked previews only).
- Writes diagnostics exclusively to `stderr` so `stdout` remains pure JSON-RPC 2.0 framing.

## Output Format

- All 30 tools return MCP `structuredContent` alongside a pretty-printed JSON `content` text block.
- Read-only `breefer://` resources are exposed through `resources/list`, `resources/templates/list`, and `resources/read` (for example `breefer://nodes`, `breefer://workflows`, `breefer://runs`, `breefer://model-policy`).
- Include `breefer_import_n8n_workflow`, custom node CRUD/test tools, workflow versions/rollback, model policy updates, and run cancellation.
