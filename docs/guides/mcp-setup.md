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

## Available MCP Tools (32)

Every tool returns both a JSON text block and MCP `structuredContent`, and the server exposes read-only `breefer://` resources for clients that support them.

| Tool                                    | Purpose                                                          |
| --------------------------------------- | ---------------------------------------------------------------- |
| `breefer_setup_status`                  | Verify `.env`, `data/`, and API reachability                     |
| `breefer_health`                        | Check `GET /api/health`                                          |
| `breefer_list_nodes`                    | Inspect built-in and custom nodes and parameter schemas          |
| `breefer_list_providers`                | Inspect LLM providers, models, pricing, and policy               |
| `breefer_list_credential_types`         | List credential types and required fields                        |
| `breefer_list_workflows`                | List saved workflows (paginated)                                 |
| `breefer_get_workflow`                  | Fetch full workflow graph                                        |
| `breefer_create_workflow`               | Create a new workflow                                            |
| `breefer_update_workflow`               | Update an existing workflow (creates a version snapshot)         |
| `breefer_delete_workflow`               | Delete a workflow                                                |
| `breefer_list_workflow_versions`        | List version snapshots for a workflow                            |
| `breefer_rollback_workflow`             | Roll a workflow back to a previous version                       |
| `breefer_export_workflow_yaml`          | Export workflow as YAML                                          |
| `breefer_import_workflow_yaml`          | Import workflow from YAML (auto-detects n8n exports)             |
| `breefer_import_n8n_workflow`           | Import an n8n JSON export with warnings and conversion stats     |
| `breefer_list_templates`                | List built-in workflow templates from the Discover gallery       |
| `breefer_create_workflow_from_template` | Create a saved workflow from a built-in template                 |
| `breefer_run_workflow`                  | Run (`manual`) or validate (`dry_run`) a workflow                |
| `breefer_list_runs`                     | List execution history (filterable by status)                    |
| `breefer_get_run`                       | Inspect per-node outputs, errors, and fix hints                  |
| `breefer_cancel_run`                    | Cancel an active execution run                                   |
| `breefer_get_costs`                     | Read token, cost, and latency analytics                          |
| `breefer_list_credentials`              | List masked credential previews (never raw secrets)              |
| `breefer_get_model_policy`              | Read workspace model allow/deny policy                           |
| `breefer_update_model_policy`           | Replace workspace model allow/deny rules                         |
| `breefer_list_audit_logs`               | Read policy, credential, workflow, and custom node audit entries |
| `breefer_list_custom_nodes`             | List saved custom JavaScript nodes                               |
| `breefer_get_custom_node`               | Fetch a custom node definition                                   |
| `breefer_create_custom_node`            | Create and register a custom JavaScript node                     |
| `breefer_update_custom_node`            | Update an existing custom node (omitted fields are preserved)    |
| `breefer_delete_custom_node`            | Delete a custom node                                             |
| `breefer_test_custom_node`              | Execute a stored custom node or full spec against sample input   |

### Resources

Clients with MCP resource support can also read:

- `breefer://nodes`, `breefer://providers`, `breefer://workflows`, `breefer://runs`, `breefer://model-policy`, `breefer://credentials`, `breefer://audit-logs`
- Templates: `breefer://workflows/{workflowId}`, `breefer://runs/{runId}`, `breefer://custom-nodes/{nodeId}`
