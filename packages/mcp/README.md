# `@breefer/mcp`

Model Context Protocol (MCP) stdio control server for Breefer Beacon. Compatible with **Claude Desktop**, **Antigravity**, **Codex CLI**, **Cursor**, and any MCP-enabled chatbot or coding agent.

## Configuration

Set `BREEFER_API_URL` (defaults to `http://localhost:4000`).

See [docs/guides/mcp-setup.md](../../docs/guides/mcp-setup.md) for copy-paste client configs.

## Security

- Never exposes raw credentials (`breefer_list_credentials` returns masked previews only).
- Writes diagnostics exclusively to `stderr` so `stdout` remains pure JSON-RPC 2.0 framing.
