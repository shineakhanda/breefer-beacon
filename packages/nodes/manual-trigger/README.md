# `@breefer/node-manual-trigger`

## Purpose

Starts a workflow run manually from the editor, API, or CLI with an optional default JSON payload.

## Parameters

| Name             | Type   | Required | Default | Description                                                     |
| ---------------- | ------ | -------- | ------- | --------------------------------------------------------------- |
| `defaultPayload` | `json` | No       | `{}`    | Fallback JSON payload merged beneath any runtime trigger input. |

## Outputs

- **`main`** (`json`): Emits `{ triggeredAt, correlationId, ...payload }`.

## Example Workflow JSON

```json
{
  "nodes": [
    {
      "id": "trigger-1",
      "type": "breefer.manualTrigger",
      "name": "Manual Start",
      "position": { "x": 80, "y": 140 },
      "parameters": {
        "defaultPayload": { "topic": "Release Readiness" }
      }
    }
  ],
  "edges": []
}
```

## Known Limitations

- Does not listen for inbound HTTP webhooks or cron ticks; use dedicated webhook or schedule triggers for automated runs.
