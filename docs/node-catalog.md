# Node Catalog Reference

> Generated automatically from registered node metadata via `pnpm docs:catalog`. Do not edit manually.

| ID                        | Name             | Category       | Version | Description                                                                               |
| ------------------------- | ---------------- | -------------- | ------- | ----------------------------------------------------------------------------------------- |
| `breefer.jsonTransform`   | JSON Transform   | Data Transform | 1.0.0   | Builds a reshaped JSON object using {{input.*}} template mappings.                        |
| `breefer.httpRequest`     | HTTP Request     | HTTP/API       | 1.0.0   | Sends an outbound HTTP/HTTPS request with SSRF protection.                                |
| `breefer.llmChat`         | LLM Chat         | LLM            | 1.0.0   | Generates or streams a completion from a configured LLM provider.                         |
| `breefer.loopForEach`     | For Each (Loop)  | Logic/Flow     | 1.0.0   | Maps over an array field with a max-iteration guard.                                      |
| `breefer.ifCondition`     | IF Condition     | Logic/Flow     | 1.0.0   | Routes execution down the true or false branch based on a comparison.                     |
| `breefer.mergeCombine`    | Merge Branches   | Logic/Flow     | 1.0.0   | Combines incoming branch payloads into a single object.                                   |
| `breefer.switchRouter`    | Switch Router    | Logic/Flow     | 1.0.0   | Routes execution to case1, case2, case3, or default based on a field value.               |
| `breefer.delayWait`       | Wait / Delay     | Logic/Flow     | 1.0.0   | Pauses execution for a specified duration in milliseconds (cancellable).                  |
| `breefer.manualTrigger`   | Manual Trigger   | Triggers       | 1.0.0   | Starts a workflow manually with an optional JSON payload.                                 |
| `breefer.scheduleTrigger` | Schedule Trigger | Triggers       | 1.0.0   | Starts a workflow automatically on a recurring interval managed by the Breefer scheduler. |
| `breefer.webhookTrigger`  | Webhook Trigger  | Triggers       | 1.0.0   | Starts a workflow when POST /api/webhooks/:workflowId is called.                          |
| `breefer.codeEval`        | Code (JS)        | Utility        | 1.0.0   | Transforms input JSON using a timeout-bounded JavaScript expression.                      |

## JSON Transform (`breefer.jsonTransform`)

- **Category**: Data Transform
- **Version**: 1.0.0
- **Description**: Builds a reshaped JSON object using {{input.*}} template mappings.
- **Inputs**: `main` (json)
- **Outputs**: `main` (json)

### Parameters

| Name       | Label                | Type   | Required | Default                                                                      |
| ---------- | -------------------- | ------ | -------- | ---------------------------------------------------------------------------- |
| `template` | Output JSON Template | `json` | Yes      | `{"summary":"{{input.text}}","sourceCorrelation":"{{input.correlationId}}"}` |

## HTTP Request (`breefer.httpRequest`)

- **Category**: HTTP/API
- **Version**: 1.0.0
- **Description**: Sends an outbound HTTP/HTTPS request with SSRF protection.
- **Inputs**: `main` (json)
- **Outputs**: `main` (json)

### Parameters

| Name        | Label          | Type     | Required | Default |
| ----------- | -------------- | -------- | -------- | ------- |
| `method`    | HTTP Method    | `select` | Yes      | `"GET"` |
| `url`       | URL            | `string` | Yes      | —       |
| `headers`   | Headers (JSON) | `json`   | No       | `{}`    |
| `body`      | Body (JSON)    | `json`   | No       | —       |
| `timeoutMs` | Timeout (ms)   | `number` | No       | `15000` |

## LLM Chat (`breefer.llmChat`)

- **Category**: LLM
- **Version**: 1.0.0
- **Description**: Generates or streams a completion from a configured LLM provider.
- **Inputs**: `main` (json)
- **Outputs**: `main` (json)

### Parameters

| Name           | Label                            | Type       | Required | Default                                                          |
| -------------- | -------------------------------- | ---------- | -------- | ---------------------------------------------------------------- |
| `provider`     | Provider                         | `select`   | Yes      | `"gemini"`                                                       |
| `model`        | Model                            | `model`    | Yes      | `"gemini-2.5-flash"`                                             |
| `customModel`  | Custom Model Override (optional) | `string`   | No       | `""`                                                             |
| `systemPrompt` | System Prompt                    | `textarea` | No       | `"You are a concise, accurate technical assistant."`             |
| `userPrompt`   | User Prompt                      | `textarea` | Yes      | `"Analyze this payload and summarize the key points: {{input}}"` |
| `temperature`  | Temperature                      | `number`   | No       | `0.2`                                                            |
| `maxTokens`    | Max Output Tokens                | `number`   | No       | `1024`                                                           |
| `stream`       | Stream Tokens                    | `boolean`  | No       | `true`                                                           |
| `jsonMode`     | JSON Output Mode                 | `boolean`  | No       | `false`                                                          |

## For Each (Loop) (`breefer.loopForEach`)

- **Category**: Logic/Flow
- **Version**: 1.0.0
- **Description**: Maps over an array field with a max-iteration guard.
- **Inputs**: `main` (json)
- **Outputs**: `main` (json)

### Parameters

| Name            | Label                | Type     | Required | Default      |
| --------------- | -------------------- | -------- | -------- | ------------ |
| `itemsPath`     | Array Field Path     | `string` | Yes      | `"items"`    |
| `itemTemplate`  | Per-Item Template    | `string` | Yes      | `"{{item}}"` |
| `maxIterations` | Max Iterations Guard | `number` | Yes      | `100`        |

## IF Condition (`breefer.ifCondition`)

- **Category**: Logic/Flow
- **Version**: 1.0.0
- **Description**: Routes execution down the true or false branch based on a comparison.
- **Inputs**: `main` (json)
- **Outputs**: `true` (json), `false` (json)

### Parameters

| Name         | Label                           | Type     | Required | Default              |
| ------------ | ------------------------------- | -------- | -------- | -------------------- |
| `leftValue`  | Left Value (template supported) | `string` | Yes      | `"{{input.status}}"` |
| `operator`   | Operator                        | `select` | Yes      | `"equals"`           |
| `rightValue` | Right Value                     | `string` | No       | `""`                 |

## Merge Branches (`breefer.mergeCombine`)

- **Category**: Logic/Flow
- **Version**: 1.0.0
- **Description**: Combines incoming branch payloads into a single object.
- **Inputs**: `main` (json)
- **Outputs**: `main` (json)

### Parameters

| Name   | Label      | Type     | Required | Default     |
| ------ | ---------- | -------- | -------- | ----------- |
| `mode` | Merge Mode | `select` | Yes      | `"shallow"` |

## Switch Router (`breefer.switchRouter`)

- **Category**: Logic/Flow
- **Version**: 1.0.0
- **Description**: Routes execution to case1, case2, case3, or default based on a field value.
- **Inputs**: `main` (json)
- **Outputs**: `case1` (json), `case2` (json), `case3` (json), `default` (json)

### Parameters

| Name         | Label            | Type     | Required | Default            |
| ------------ | ---------------- | -------- | -------- | ------------------ |
| `expression` | Value Expression | `string` | Yes      | `"{{input.type}}"` |
| `case1Value` | Case 1 Match     | `string` | No       | `""`               |
| `case2Value` | Case 2 Match     | `string` | No       | `""`               |
| `case3Value` | Case 3 Match     | `string` | No       | `""`               |

## Wait / Delay (`breefer.delayWait`)

- **Category**: Logic/Flow
- **Version**: 1.0.0
- **Description**: Pauses execution for a specified duration in milliseconds (cancellable).
- **Inputs**: `main` (json)
- **Outputs**: `main` (json)

### Parameters

| Name      | Label      | Type     | Required | Default |
| --------- | ---------- | -------- | -------- | ------- |
| `delayMs` | Delay (ms) | `number` | Yes      | `1000`  |

## Manual Trigger (`breefer.manualTrigger`)

- **Category**: Triggers
- **Version**: 1.0.0
- **Description**: Starts a workflow manually with an optional JSON payload.
- **Inputs**: None (Trigger)
- **Outputs**: `main` (json)

### Parameters

| Name             | Label                  | Type   | Required | Default                                            |
| ---------------- | ---------------------- | ------ | -------- | -------------------------------------------------- |
| `defaultPayload` | Default Payload (JSON) | `json` | No       | `{"topic":"Quarterly engineering status summary"}` |

## Schedule Trigger (`breefer.scheduleTrigger`)

- **Category**: Triggers
- **Version**: 1.0.0
- **Description**: Starts a workflow automatically on a recurring interval managed by the Breefer scheduler.
- **Inputs**: None (Trigger)
- **Outputs**: `main` (json)

### Parameters

| Name              | Label                           | Type      | Required | Default |
| ----------------- | ------------------------------- | --------- | -------- | ------- |
| `intervalSeconds` | Interval (seconds)              | `number`  | Yes      | `300`   |
| `runOnStart`      | Run immediately on server start | `boolean` | No       | `false` |

## Webhook Trigger (`breefer.webhookTrigger`)

- **Category**: Triggers
- **Version**: 1.0.0
- **Description**: Starts a workflow when POST /api/webhooks/:workflowId is called.
- **Inputs**: None (Trigger)
- **Outputs**: `main` (json)

### Parameters

| Name             | Label                 | Type     | Required | Default  |
| ---------------- | --------------------- | -------- | -------- | -------- |
| `httpMethod`     | HTTP Method           | `select` | Yes      | `"POST"` |
| `secretHeader`   | Secret Header Name    | `string` | No       | `""`     |
| `expectedSecret` | Expected Secret Value | `string` | No       | `""`     |

## Code (JS) (`breefer.codeEval`)

- **Category**: Utility
- **Version**: 1.0.0
- **Description**: Transforms input JSON using a timeout-bounded JavaScript expression.
- **Inputs**: `main` (json)
- **Outputs**: `main` (json)

### Parameters

| Name        | Label                  | Type       | Required | Default                                   |
| ----------- | ---------------------- | ---------- | -------- | ----------------------------------------- |
| `code`      | JavaScript Code        | `textarea` | Yes      | `"return { ...input, processed: true };"` |
| `timeoutMs` | Execution Timeout (ms) | `number`   | No       | `500`                                     |
