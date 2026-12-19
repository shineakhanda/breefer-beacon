# `@breefer/core`

Shared domain types, error taxonomy, secret redaction, structured JSON logger, and storage/queue port interfaces for Breefer Beacon.

## Usage

```ts
import { BeaconError, createLogger, redactSecrets } from '@breefer/core';

const logger = createLogger({ service: 'worker', correlationId: 'req-123' });
logger.info('Starting node execution', { nodeId: 'n1' });

const safe = redactSecrets({ apiKey: 'sk-secret-value', url: 'https://example.com' }, [
  'sk-secret-value',
]);
```

## Responsibilities

- Zero runtime dependencies on databases, HTTP frameworks, or UI libraries.
- Defines repository and queue interfaces (`WorkflowRepository`, `RunRepository`, `SecretStore`, `JobQueue`).
- Provides `BeaconError` with `category`, `retryable`, and `fixHint` so every failure tells operators what failed, why, and what to do next.
