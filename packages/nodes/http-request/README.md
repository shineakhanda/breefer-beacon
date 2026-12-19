# `@breefer/node-http-request`

## Purpose

Performs outbound HTTP/HTTPS requests with built-in SSRF protection, template interpolation, and structured error classification.

## Parameters

| Name        | Type     | Required | Default | Description                                                  |
| ----------- | -------- | -------- | ------- | ------------------------------------------------------------ |
| `method`    | `select` | Yes      | `GET`   | HTTP verb (`GET`, `POST`, `PUT`, `PATCH`, `DELETE`).         |
| `url`       | `string` | Yes      | —       | Target HTTP/HTTPS URL. Supports `{{input.field}}` templates. |
| `headers`   | `json`   | No       | `{}`    | Request headers as key/value JSON.                           |
| `body`      | `json`   | No       | `null`  | Request JSON body for `POST`, `PUT`, or `PATCH`.             |
| `timeoutMs` | `number` | No       | `15000` | Request timeout in milliseconds (100–120000).                |

## Outputs

- **`main`** (`json`): `{ status, headers, data }`.

## Example Workflow JSON

```json
{
  "nodes": [
    {
      "id": "http-1",
      "type": "breefer.httpRequest",
      "name": "Fetch Repo Metadata",
      "position": { "x": 340, "y": 140 },
      "parameters": {
        "method": "GET",
        "url": "https://api.github.com/repos/nodejs/node",
        "timeoutMs": 10000
      }
    }
  ],
  "edges": []
}
```

## Known Limitations

- Private network ranges (`127.0.0.0/8`, `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `169.254.0.0/16`, `::1`, `fc00::/7`, `fe80::/10`) are blocked by default for SSRF protection unless explicitly permitted via `BREEFER_HTTP_ALLOWLIST` or `BREEFER_HTTP_ALLOW_PRIVATE=true`.
- Binary streaming downloads are not supported in this version; responses are decoded as UTF-8 JSON or text.
