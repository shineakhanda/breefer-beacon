# `@breefer/node-llm-chat`

## Purpose

Invokes a configured LLM provider (`gemini`, etc.) with optional streaming, system instructions, template interpolation, token accounting, and server-side model policy enforcement.

## Parameters

| Name           | Type       | Required | Default            | Description                                                        |
| -------------- | ---------- | -------- | ------------------ | ------------------------------------------------------------------ |
| `provider`     | `select`   | Yes      | `gemini`           | Provider adapter ID.                                               |
| `model`        | `model`    | Yes      | `gemini-2.5-flash` | Target model ID (subject to workspace model policy).               |
| `systemPrompt` | `textarea` | No       | `""`               | Optional system instruction. Supports `{{input.field}}` templates. |
| `userPrompt`   | `textarea` | Yes      | —                  | Prompt sent to the model. Supports `{{input.field}}` templates.    |
| `temperature`  | `number`   | No       | `0.2`              | Sampling temperature (`0` to `2`).                                 |
| `maxTokens`    | `number`   | No       | `1024`             | Maximum output tokens (`1` to `65536`).                            |
| `stream`       | `boolean`  | No       | `true`             | Stream tokens incrementally to the UI during execution.            |
| `jsonMode`     | `boolean`  | No       | `false`            | Request JSON-formatted output when supported by the model.         |

## Outputs

- **`main`** (`json`): `{ text, model, provider, finishReason, usage, costUsd }`.

## Example Workflow JSON

```json
{
  "nodes": [
    {
      "id": "llm-1",
      "type": "breefer.llmChat",
      "name": "Summarize Payload",
      "position": { "x": 360, "y": 140 },
      "parameters": {
        "provider": "gemini",
        "model": "gemini-2.5-flash",
        "userPrompt": "Summarize in 3 bullet points: {{input.topic}}",
        "stream": true
      }
    }
  ],
  "edges": []
}
```

## Known Limitations

- Requires a configured provider credential matching the selected provider's `credentialType`.
- `jsonMode` relies on provider/model support; inspect `finishReason` and validate downstream JSON before strict parsing.
