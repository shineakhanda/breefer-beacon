# MCP Control Setup (Claude, Antigravity, Codex, Cursor)

Breefer Beacon ships a stdio **Model Context Protocol (MCP)** server in [`packages/mcp`](../../packages/mcp) so any MCP-compatible chatbot or coding agent can inspect, set up, create, update, dry-run, execute, and monitor workflows.

## Prerequisites

```bash
pnpm setup
pnpm install
pnpm build
pnpm start    # or pnpm dev (keeps API at http://localhost:4000)
```

Replace `/ABS/PATH/TO/breefer_beacon` below with your absolute clone path (on Windows use forward slashes or escaped backslashes, e.g. `C:/projects/breefer_beacon`).

## Claude Desktop (`claude_desktop_config.json`)

- **Windows**: `%APPDATA%\Claude\claude_desktop_config.json`
- **macOS**: `~/Library/Application Support/Claude/claude_desktop_config.json`
- **Linux**: `~/.config/Claude/claude_desktop_config.json`

```json
{
  "mcpServers": {
    "breefer-beacon": {
      "command": "node",
      "args": ["/ABS/PATH/TO/breefer_beacon/packages/mcp/dist/index.js"],
      "env": {
        "BREEFER_API_URL": "http://localhost:4000"
      }
    }
  }
}
```

## Antigravity / Cursor / Generic MCP Clients

Add the same stdio entry to your client's `mcpServers` config:

```json
{
  "mcpServers": {
    "breefer-beacon": {
      "command": "node",
      "args": ["/ABS/PATH/TO/breefer_beacon/packages/mcp/dist/index.js"],
      "env": {
        "BREEFER_API_URL": "http://localhost:4000"
      }
    }
  }
}
```

## Codex CLI (`~/.codex/config.toml`)

```toml
[mcp_servers.breefer_beacon]
command = "node"
args = ["/ABS/PATH/TO/breefer_beacon/packages/mcp/dist/index.js"]
env = { BREEFER_API_URL = "http://localhost:4000" }
```

## Available MCP Tools (16)

| Tool                           | Purpose                                                  |
| ------------------------------ | -------------------------------------------------------- |
| `breefer_setup_status`         | Verify `.env`, `data/`, and API reachability             |
| `breefer_health`               | Check `GET /api/health`                                  |
| `breefer_list_nodes`           | Inspect registered nodes and parameter schemas           |
| `breefer_list_providers`       | Inspect LLM providers, models, pricing, and policy       |
| `breefer_list_workflows`       | List saved workflows (paginated)                         |
| `breefer_get_workflow`         | Fetch full workflow graph                                |
| `breefer_create_workflow`      | Create a new workflow                                    |
| `breefer_update_workflow`      | Update an existing workflow (creates a version snapshot) |
| `breefer_export_workflow_yaml` | Export workflow as YAML                                  |
| `breefer_import_workflow_yaml` | Import workflow from YAML                                |
| `breefer_run_workflow`         | Run (`manual`) or validate (`dry_run`) a workflow        |
| `breefer_list_runs`            | List execution history (filterable by status)            |
| `breefer_get_run`              | Inspect per-node outputs, errors, and fix hints          |
| `breefer_get_costs`            | Read token, cost, and latency analytics                  |
| `breefer_list_credentials`     | List masked credential previews (never raw secrets)      |
| `breefer_get_model_policy`     | Read workspace model allow/deny policy                   |
