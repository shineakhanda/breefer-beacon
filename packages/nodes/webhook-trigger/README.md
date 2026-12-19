# `@breefer/node-webhook-trigger`

Starts a workflow when an external service calls `POST /api/webhooks/:workflowId`.

## Parameters

| Name             | Type     | Required | Default | Description                                                                  |
| ---------------- | -------- | -------- | ------- | ---------------------------------------------------------------------------- |
| `httpMethod`     | `select` | Yes      | `POST`  | Allowed HTTP verb (`POST` or `GET`).                                         |
| `secretHeader`   | `string` | No       | `""`    | Optional header name (`x-webhook-secret`) verified against `expectedSecret`. |
| `expectedSecret` | `string` | No       | `""`    | Optional shared secret string for simple webhook verification.               |

## Outputs

- **`main`** (`json`): Normalized `{ method, headers, query, body, receivedAt }`.
