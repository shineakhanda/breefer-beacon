# Importing n8n Workflows

Breefer Beacon can import standard n8n workflow exports (the JSON produced by **n8n → Download** or **n8n → Export as JSON**, which contains `nodes` and `connections`).

## How to Import

### Web UI

1. Open **Workflows**.
2. Click **Import YAML / n8n** in the left sidebar.
3. Select an `.json`, `.yaml`, or `.yml` file.
4. If the file is an n8n export, Breefer converts it automatically and displays any conversion warnings in the execution drawer.

### API

Dedicated n8n endpoint:

```bash
curl -X POST http://localhost:4000/api/workflows/import-n8n \
  -H "Content-Type: application/json" \
  -H "X-Breefer-CSRF: 1" \
  -d '{ "workflow": { "name": "My n8n flow", "nodes": [], "connections": {} } }'
```

You can also send `{ "json": "<raw n8n JSON string>" }` or paste the n8n document in `{ "workflow": { ... } }`. The response contains:

```json
{
  "workflow": { "id": "...", "name": "...", "nodes": [], "edges": [] },
  "warnings": ["..."],
  "stats": {
    "totalNodes": 5,
    "mappedNodes": 4,
    "placeholderNodes": 1,
    "skippedNodes": 0,
    "importedEdges": 4,
    "warnings": 1
  }
}
```

The generic `POST /api/workflows/import` endpoint with `{ "yaml": "..." }` also auto-detects n8n documents and converts them.

## Node Mapping

| n8n node type                                      | Breefer node                     | Notes                                                                                                   |
| -------------------------------------------------- | -------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `manualTrigger`, `start`, `executeWorkflowTrigger` | `breefer.manualTrigger`          | Trigger payload reset to empty defaults.                                                                |
| `webhook`                                          | `breefer.webhookTrigger`         | GET/POST preserved; n8n paths become `/api/webhooks/:workflowId`.                                       |
| `scheduleTrigger`, `cron`                          | `breefer.scheduleTrigger`        | Interval rules mapped to `intervalSeconds`; cron triggers fall back to a fixed interval with a warning. |
| `httpRequest`                                      | `breefer.httpRequest`            | Method, URL, query params, headers, body, and timeout mapped.                                           |
| `set` / `editFields`                               | `breefer.jsonTransform`          | Assignments mapped to a JSON template; expressions converted.                                           |
| `if` / `filter`                                    | `breefer.ifCondition`            | First condition mapped to `leftValue` / `operator` / `rightValue`.                                      |
| `switch` / `router`                                | `breefer.switchRouter`           | Up to 3 cases mapped to `case1`–`case3`; extra cases go to `default`.                                   |
| `merge` / `compareMerge`                           | `breefer.mergeCombine`           | Shallow flatten mode.                                                                                   |
| `wait`                                             | `breefer.delayWait`              | Amount/unit converted to milliseconds (clamped 10–300000 ms).                                           |
| `code` / `function`                                | `breefer.codeEval`               | `$input`, `$json`, and `items` shims added; review and test custom logic.                               |
| `splitInBatches`, `loopOverItems`, `loop`          | `breefer.loopForEach`            | Approximate map operation; iterative looping is not replicated exactly.                                 |
| `noOp`, `respondToWebhook`, unknown types          | `breefer.codeEval` (passthrough) | Marked as placeholder in warnings and stats.                                                            |
| OpenAI / Anthropic / Gemini / Ollama / `lmChat*`   | `breefer.llmChat`                | Provider, model, prompt, temperature, and max tokens mapped best-effort.                                |

### Connections and Expressions

- n8n `connections.main[outputIndex]` arrays become Breefer edges. Branching nodes map output indexes to ports: IF → `true`/`false`, Switch → `case1`/`case2`/`case3`/`default`.
- n8n expressions such as `={{ $json.field }}` and `={{ $json["field"] }}` are converted to Breefer templates such as `{{input.field}}`.
- Disabled nodes are skipped and reported in warnings.

## Known Limitations

- n8n credentials are stored separately from workflow exports, so they are never imported. Re-bind Breefer credentials in the node inspector.
- Complex n8n expressions (`$node`, `$items`, `$now`, code snippets inside expressions) are not fully evaluated; the importer reports warnings where conversion is approximate.
- n8n webhook paths, sub-workflow execution, error workflows, and binary items are not mapped exactly.
- Iterative loop/batch behavior and multi-output Switch cases beyond 3 are approximated.
- Always run **Dry run** and review import warnings before running an imported workflow in production.
