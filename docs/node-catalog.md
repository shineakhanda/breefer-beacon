# Node Catalog Reference

> Generated automatically from registered node metadata via `pnpm docs:catalog`. Do not edit manually.

| ID                        | Name                 | Category       | Version | Description                                                                                                |
| ------------------------- | -------------------- | -------------- | ------- | ---------------------------------------------------------------------------------------------------------- |
| `breefer.aggregateItems`  | Aggregate Items      | Data Transform | 1.0.0   | Groups items and computes count, sum, average, min, max, distinct count, first, last, or collected values. |
| `breefer.csv`             | CSV Parse / Generate | Data Transform | 1.0.0   | Parses quoted CSV text into JSON items or serializes an items array back to CSV.                           |
| `breefer.dateTime`        | Date & Time          | Data Transform | 1.0.0   | Creates, parses, offsets, and formats dates with IANA time zone support.                                   |
| `breefer.editFields`      | Edit Fields (Set)    | Data Transform | 1.0.0   | Creates or overwrites fields with template-aware values and optionally keeps existing fields.              |
| `breefer.filterItems`     | Filter Items         | Data Transform | 1.0.0   | Filters an array of items using one or more field conditions (all or any).                                 |
| `breefer.jsonTransform`   | JSON Transform       | Data Transform | 1.0.0   | Builds a reshaped JSON object using {{input.*}} template mappings.                                         |
| `breefer.regex`           | Regex Extract        | Data Transform | 1.0.0   | Tests, extracts, or replaces text with regular expressions including named capture groups.                 |
| `breefer.sortItems`       | Sort Items           | Data Transform | 1.0.0   | Sorts an array of items by a field or whole-value string with optional limit.                              |
| `breefer.splitOut`        | Split Out            | Data Transform | 1.0.0   | Copies an array from any nested input field into a standard target items array for downstream nodes.       |
| `breefer.fileRead`        | Read File            | Files          | 1.0.0   | Reads a UTF-8 or Base64 file from the sandboxed workflow files directory (BREEFER_FILES_DIR).              |
| `breefer.fileWrite`       | Write File           | Files          | 1.0.0   | Writes or appends UTF-8/Base64 content inside the sandboxed workflow files directory.                      |
| `breefer.httpRequest`     | HTTP Request         | HTTP/API       | 1.0.0   | Sends an outbound HTTP/HTTPS request with SSRF protection.                                                 |
| `breefer.llmChat`         | LLM Chat             | LLM            | 1.0.0   | Generates or streams a completion from a configured LLM provider.                                          |
| `breefer.loopForEach`     | For Each (Loop)      | Logic/Flow     | 1.0.0   | Maps over an array field with a max-iteration guard.                                                       |
| `breefer.ifCondition`     | IF Condition         | Logic/Flow     | 1.0.0   | Routes execution down the true or false branch based on a comparison.                                      |
| `breefer.mergeCombine`    | Merge Branches       | Logic/Flow     | 1.0.0   | Combines incoming branch payloads into a single object.                                                    |
| `breefer.switchRouter`    | Switch Router        | Logic/Flow     | 1.0.0   | Routes execution to case1, case2, case3, or default based on a field value.                                |
| `breefer.delayWait`       | Wait / Delay         | Logic/Flow     | 1.0.0   | Pauses execution for a specified duration in milliseconds (cancellable).                                   |
| `breefer.discordWebhook`  | Discord Webhook      | Messaging      | 1.0.0   | Posts a templated message and optional embeds to a Discord webhook.                                        |
| `breefer.ntfyPublish`     | ntfy Publish         | Messaging      | 1.0.0   | Publishes a push notification to any ntfy.sh or self-hosted ntfy server.                                   |
| `breefer.slackMessage`    | Slack Message        | Messaging      | 1.0.0   | Posts a templated message (with optional Block Kit blocks) to a Slack incoming webhook.                    |
| `breefer.telegramSend`    | Telegram Message     | Messaging      | 1.0.0   | Sends a message through the Telegram Bot API using a bot token credential.                                 |
| `breefer.manualTrigger`   | Manual Trigger       | Triggers       | 1.0.0   | Starts a workflow manually with an optional JSON payload.                                                  |
| `breefer.scheduleTrigger` | Schedule Trigger     | Triggers       | 1.0.0   | Starts a workflow automatically on a recurring interval managed by the Breefer scheduler.                  |
| `breefer.webhookTrigger`  | Webhook Trigger      | Triggers       | 1.0.0   | Starts a workflow when POST /api/webhooks/:workflowId is called.                                           |
| `breefer.codeEval`        | Code (JS)            | Utility        | 1.0.0   | Transforms input JSON using a timeout-bounded JavaScript expression.                                       |
| `breefer.hash`            | Hash & Encode        | Utility        | 1.0.0   | Computes hashes/HMACs, encodes or decodes Base64/hex/URL text, and generates UUIDs.                        |

## Aggregate Items (`breefer.aggregateItems`)

- **Category**: Data Transform
- **Version**: 1.0.0
- **Description**: Groups items and computes count, sum, average, min, max, distinct count, first, last, or collected values.
- **Inputs**: `main` (json)
- **Outputs**: `main` (json)

### Parameters

| Name           | Label                     | Type     | Required | Default                                                                                                                                                   |
| -------------- | ------------------------- | -------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `itemsField`   | Items Field               | `string` | Yes      | `"items"`                                                                                                                                                 |
| `groupBy`      | Group By Field            | `string` | No       | `"team"`                                                                                                                                                  |
| `aggregations` | Aggregations (JSON array) | `json`   | Yes      | `[{"operation":"count","alias":"count"},{"operation":"sum","field":"score","alias":"totalScore"},{"operation":"avg","field":"score","alias":"avgScore"}]` |
| `outputField`  | Output Field              | `string` | No       | `"groups"`                                                                                                                                                |

## CSV Parse / Generate (`breefer.csv`)

- **Category**: Data Transform
- **Version**: 1.0.0
- **Description**: Parses quoted CSV text into JSON items or serializes an items array back to CSV.
- **Inputs**: `main` (json)
- **Outputs**: `main` (json)

### Parameters

| Name         | Label                         | Type      | Required | Default   |
| ------------ | ----------------------------- | --------- | -------- | --------- |
| `operation`  | Operation                     | `select`  | Yes      | `"parse"` |
| `inputField` | Input CSV Field (parse)       | `string`  | No       | `"csv"`   |
| `itemsField` | Items Field (parse/stringify) | `string`  | No       | `"items"` |
| `delimiter`  | Delimiter                     | `string`  | No       | `","`     |
| `hasHeader`  | First Row Is Header           | `boolean` | No       | `true`    |
| `columns`    | Columns (stringify, optional) | `string`  | No       | `""`      |

## Date & Time (`breefer.dateTime`)

- **Category**: Data Transform
- **Version**: 1.0.0
- **Description**: Creates, parses, offsets, and formats dates with IANA time zone support.
- **Inputs**: `main` (json)
- **Outputs**: `main` (json)

### Parameters

| Name          | Label            | Type     | Required | Default       |
| ------------- | ---------------- | -------- | -------- | ------------- |
| `operation`   | Operation        | `select` | Yes      | `"now"`       |
| `inputField`  | Input Date Field | `string` | No       | `"timestamp"` |
| `amount`      | Amount           | `number` | No       | `1`           |
| `unit`        | Unit             | `select` | No       | `"days"`      |
| `formatStyle` | Format Style     | `select` | No       | `"iso"`       |
| `timeZone`    | Time Zone        | `string` | No       | `"UTC"`       |
| `locale`      | Locale           | `string` | No       | `"en-US"`     |

## Edit Fields (Set) (`breefer.editFields`)

- **Category**: Data Transform
- **Version**: 1.0.0
- **Description**: Creates or overwrites fields with template-aware values and optionally keeps existing fields.
- **Inputs**: `main` (json)
- **Outputs**: `main` (json)

### Parameters

| Name           | Label                           | Type      | Required | Default                                               |
| -------------- | ------------------------------- | --------- | -------- | ----------------------------------------------------- |
| `fields`       | Fields to Set (JSON)            | `json`    | Yes      | `{"message":"Hello {{input.name}}","processed":true}` |
| `keepInput`    | Include Input Fields            | `boolean` | No       | `true`                                                |
| `removeFields` | Remove Fields (comma-separated) | `string`  | No       | `""`                                                  |

## Filter Items (`breefer.filterItems`)

- **Category**: Data Transform
- **Version**: 1.0.0
- **Description**: Filters an array of items using one or more field conditions (all or any).
- **Inputs**: `main` (json)
- **Outputs**: `main` (json)

### Parameters

| Name         | Label                   | Type     | Required | Default                                           |
| ------------ | ----------------------- | -------- | -------- | ------------------------------------------------- |
| `itemsField` | Items Field             | `string` | Yes      | `"items"`                                         |
| `conditions` | Conditions (JSON array) | `json`   | Yes      | `[{"field":"score","operator":"gte","value":80}]` |
| `matchMode`  | Match Mode              | `select` | No       | `"all"`                                           |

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

## Regex Extract (`breefer.regex`)

- **Category**: Data Transform
- **Version**: 1.0.0
- **Description**: Tests, extracts, or replaces text with regular expressions including named capture groups.
- **Inputs**: `main` (json)
- **Outputs**: `main` (json)

### Parameters

| Name          | Label                            | Type       | Required | Default              |
| ------------- | -------------------------------- | ---------- | -------- | -------------------- |
| `mode`        | Mode                             | `select`   | Yes      | `"match"`            |
| `value`       | Input Text (templates supported) | `textarea` | Yes      | `"{{input.text}}"`   |
| `pattern`     | Regular Expression               | `string`   | Yes      | `"([A-Z]{2,}-\\d+)"` |
| `flags`       | Flags                            | `string`   | No       | `"g"`                |
| `replacement` | Replacement (replace mode)       | `string`   | No       | `""`                 |

## Sort Items (`breefer.sortItems`)

- **Category**: Data Transform
- **Version**: 1.0.0
- **Description**: Sorts an array of items by a field or whole-value string with optional limit.
- **Inputs**: `main` (json)
- **Outputs**: `main` (json)

### Parameters

| Name         | Label                | Type     | Required | Default   |
| ------------ | -------------------- | -------- | -------- | --------- |
| `itemsField` | Items Field          | `string` | Yes      | `"items"` |
| `field`      | Sort Field           | `string` | No       | `"score"` |
| `direction`  | Direction            | `select` | Yes      | `"desc"`  |
| `valueType`  | Compare As           | `select` | No       | `"auto"`  |
| `limit`      | Keep Top N (0 = all) | `number` | No       | `0`       |

## Split Out (`breefer.splitOut`)

- **Category**: Data Transform
- **Version**: 1.0.0
- **Description**: Copies an array from any nested input field into a standard target items array for downstream nodes.
- **Inputs**: `main` (json)
- **Outputs**: `main` (json)

### Parameters

| Name          | Label              | Type     | Required | Default          |
| ------------- | ------------------ | -------- | -------- | ---------------- |
| `sourceField` | Source Array Field | `string` | Yes      | `"data.results"` |
| `targetField` | Target Field       | `string` | Yes      | `"items"`        |

## Read File (`breefer.fileRead`)

- **Category**: Files
- **Version**: 1.0.0
- **Description**: Reads a UTF-8 or Base64 file from the sandboxed workflow files directory (BREEFER_FILES_DIR).
- **Inputs**: `main` (json)
- **Outputs**: `main` (json)

### Parameters

| Name       | Label                 | Type     | Required | Default                |
| ---------- | --------------------- | -------- | -------- | ---------------------- |
| `path`     | Relative File Path    | `string` | Yes      | `"reports/daily.json"` |
| `encoding` | Read Encoding         | `select` | No       | `"utf8"`               |
| `maxBytes` | Max File Size (bytes) | `number` | No       | `1000000`              |

## Write File (`breefer.fileWrite`)

- **Category**: Files
- **Version**: 1.0.0
- **Description**: Writes or appends UTF-8/Base64 content inside the sandboxed workflow files directory.
- **Inputs**: `main` (json)
- **Outputs**: `main` (json)

### Parameters

| Name                | Label                      | Type       | Required | Default                |
| ------------------- | -------------------------- | ---------- | -------- | ---------------------- |
| `path`              | Relative File Path         | `string`   | Yes      | `"reports/daily.json"` |
| `content`           | Content                    | `textarea` | Yes      | `"{{input}}"`          |
| `encoding`          | Content Encoding           | `select`   | No       | `"utf8"`               |
| `append`            | Append To Existing File    | `boolean`  | No       | `false`                |
| `createDirectories` | Create Missing Directories | `boolean`  | No       | `true`                 |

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

## Discord Webhook (`breefer.discordWebhook`)

- **Category**: Messaging
- **Version**: 1.0.0
- **Description**: Posts a templated message and optional embeds to a Discord webhook.
- **Inputs**: `main` (json)
- **Outputs**: `main` (json)

### Parameters

| Name       | Label                        | Type       | Required | Default               |
| ---------- | ---------------------------- | ---------- | -------- | --------------------- |
| `content`  | Message Content              | `textarea` | Yes      | `"{{input.message}}"` |
| `embeds`   | Embeds (JSON array)          | `json`     | No       | `[]`                  |
| `username` | Username Override (optional) | `string`   | No       | `""`                  |

## ntfy Publish (`breefer.ntfyPublish`)

- **Category**: Messaging
- **Version**: 1.0.0
- **Description**: Publishes a push notification to any ntfy.sh or self-hosted ntfy server.
- **Inputs**: `main` (json)
- **Outputs**: `main` (json)

### Parameters

| Name        | Label                  | Type       | Required | Default                      |
| ----------- | ---------------------- | ---------- | -------- | ---------------------------- |
| `serverUrl` | Server URL             | `string`   | Yes      | `"https://ntfy.sh"`          |
| `topic`     | Topic                  | `string`   | Yes      | `"breefer-alerts"`           |
| `message`   | Message                | `textarea` | Yes      | `"Alert: {{input.message}}"` |
| `title`     | Title                  | `string`   | No       | `"Breefer Beacon"`           |
| `priority`  | Priority               | `select`   | No       | `"3"`                        |
| `tags`      | Tags (comma-separated) | `string`   | No       | `"bell"`                     |
| `click`     | Click URL (optional)   | `string`   | No       | `""`                         |

## Slack Message (`breefer.slackMessage`)

- **Category**: Messaging
- **Version**: 1.0.0
- **Description**: Posts a templated message (with optional Block Kit blocks) to a Slack incoming webhook.
- **Inputs**: `main` (json)
- **Outputs**: `main` (json)

### Parameters

| Name      | Label                         | Type       | Required | Default                      |
| --------- | ----------------------------- | ---------- | -------- | ---------------------------- |
| `text`    | Message Text                  | `textarea` | Yes      | `"Alert: {{input.message}}"` |
| `blocks`  | Block Kit Blocks (JSON array) | `json`     | No       | `[]`                         |
| `channel` | Channel Override (optional)   | `string`   | No       | `""`                         |

## Telegram Message (`breefer.telegramSend`)

- **Category**: Messaging
- **Version**: 1.0.0
- **Description**: Sends a message through the Telegram Bot API using a bot token credential.
- **Inputs**: `main` (json)
- **Outputs**: `main` (json)

### Parameters

| Name                  | Label              | Type       | Required | Default               |
| --------------------- | ------------------ | ---------- | -------- | --------------------- |
| `chatId`              | Chat ID (optional) | `string`   | No       | `""`                  |
| `text`                | Message Text       | `textarea` | Yes      | `"{{input.message}}"` |
| `parseMode`           | Parse Mode         | `select`   | No       | `"plain"`             |
| `disableNotification` | Send Silently      | `boolean`  | No       | `false`               |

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

## Hash & Encode (`breefer.hash`)

- **Category**: Utility
- **Version**: 1.0.0
- **Description**: Computes hashes/HMACs, encodes or decodes Base64/hex/URL text, and generates UUIDs.
- **Inputs**: `main` (json)
- **Outputs**: `main` (json)

### Parameters

| Name        | Label                       | Type       | Required | Default            |
| ----------- | --------------------------- | ---------- | -------- | ------------------ |
| `operation` | Operation                   | `select`   | Yes      | `"sha256"`         |
| `value`     | Value (templates supported) | `textarea` | No       | `"{{input.text}}"` |
