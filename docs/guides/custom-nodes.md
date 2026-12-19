# Custom JavaScript Nodes

Breefer Beacon lets you build your own node types from the web UI or HTTP API without editing source code or rebuilding the monorepo. Custom nodes are stored in SQLite, registered live in `NodeRegistry`, and immediately appear in the canvas palette, command palette, and MCP tool catalog.

## Creating a Custom Node in the UI

1. Open the **Custom Nodes** tab.
2. Set a unique **Node ID** that does not start with `breefer.` (for example `custom.sentimentScore`).
3. Fill in the display name, description, category, icon, input/output ports, parameter schema (JSON), optional credential types, timeout, and JavaScript code.
4. Click **Test with sample input** to execute the code against JSON input without saving.
5. Click **Save custom node**. The node is persisted and registered right away.
6. Return to **Workflows**, add the node from the palette, and connect it.

## Node Code Contract

The code is the body of an async function with these arguments:

| Argument                                | Description                                                                                |
| --------------------------------------- | ------------------------------------------------------------------------------------------ |
| `input`                                 | Upstream node output as a frozen JSON object.                                              |
| `parameters`                            | Validated parameter values with defaults resolved from your parameter schema.              |
| `credentials`                           | Decrypted credential fields when a credential is bound in the inspector.                   |
| `helpers.interpolate(template, scope?)` | Interpolates `{{input.*}}` templates (defaults to the current input).                      |
| `helpers.fetch(url, init?)`             | SSRF-protected outbound fetch returning `{ ok, status, headers, data }` with JSON parsing. |
| `helpers.sleep(ms)`                     | Cancellable delay (max 10 seconds).                                                        |
| `console`                               | `log`, `info`, `warn`, `error` routed to the structured server logger.                     |

Return a plain JSON-serializable object to emit it on the first output port. To route to a named output port, return `{ port: 'name', data: { ... } }`. Arrays are wrapped as `{ items: [...] }`; primitives as `{ result: value }`.

### Example: Sentiment / Score Node

```javascript
const text = String(input.text ?? '');
const keywords = ['urgent', 'broken', 'refund', 'love', 'great'];
const hits = keywords.filter((k) => text.toLowerCase().includes(k));
return {
  text,
  score: hits.length,
  keywords: hits,
  checkedAt: new Date().toISOString(),
};
```

### Example: Call an External API with `helpers.fetch`

```javascript
const res = await helpers.fetch('https://api.example.com/items', {
  method: 'GET',
  headers: { accept: 'application/json' },
});
if (!res.ok) throw new Error(`Upstream returned ${res.status}`);
return { count: Array.isArray(res.data) ? res.data.length : 0, data: res.data };
```

## Parameter Schema

The **Parameters (JSON)** field accepts an array of parameter definitions matching the SDK `ParameterDefinition` shape:

```json
[
  {
    "name": "prefix",
    "label": "Prefix",
    "type": "string",
    "required": true,
    "defaultValue": "Hello",
    "ui": { "helpText": "Prepended to the output message." }
  }
]
```

Supported `type` values: `string`, `textarea`, `number`, `boolean`, `select`, `json`, `model`. Validation fields (`min`, `max`, `minLength`, `maxLength`, `pattern`) are enforced before execution.

## API Reference

| Method   | Path                     | Purpose                                                                           |
| -------- | ------------------------ | --------------------------------------------------------------------------------- |
| `GET`    | `/api/custom-nodes`      | List saved custom nodes                                                           |
| `GET`    | `/api/custom-nodes/:id`  | Fetch one custom node                                                             |
| `POST`   | `/api/custom-nodes`      | Create and register a custom node                                                 |
| `PUT`    | `/api/custom-nodes/:id`  | Update and re-register a custom node                                              |
| `DELETE` | `/api/custom-nodes/:id`  | Delete and unregister a custom node                                               |
| `POST`   | `/api/custom-nodes/test` | Execute a stored node (`id`) or inline `spec` against sample `input`/`parameters` |

Example:

```bash
curl -X POST http://localhost:4000/api/custom-nodes \
  -H "Content-Type: application/json" \
  -H "X-Breefer-CSRF: 1" \
  -d '{
    "id": "custom.upper",
    "name": "Uppercase",
    "description": "Upper-cases input.text",
    "category": "Custom",
    "inputs": [{ "name": "main", "type": "json" }],
    "outputs": [{ "name": "main", "type": "json" }],
    "parameters": [],
    "credentialTypes": [],
    "code": "return { text: String(input.text || \"\").toUpperCase() };",
    "timeoutMs": 1000
  }'
```

## Security and Limits

- Code runs in a `node:vm` context with string `eval` and WebAssembly code generation disabled.
- Execution is bounded by `timeoutMs` (50–30000 ms) and the workflow cancellation `AbortSignal`.
- `helpers.fetch` applies Breefer's SSRF protection (private/loopback/link-local ranges blocked unless allowlisted).
- Custom nodes are authored at the same trust level as server plugins. Only allow trusted operators to edit them.
- Outputs and errors are redacted against known credentials before being stored in run history.
- Custom node IDs cannot start with `breefer.` so built-in nodes cannot be overridden.
