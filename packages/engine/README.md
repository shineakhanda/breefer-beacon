# `@breefer/engine`

Storage-agnostic and queue-agnostic workflow execution engine for Breefer Beacon.

## Usage

```ts
import { WorkflowEngine, MetricsCollector } from '@breefer/engine';

const engine = new WorkflowEngine({
  nodeRegistry,
  providerRegistry,
  secretStore,
  runRepository,
  policyRepository,
  auditLogRepository,
  logger,
  metrics: new MetricsCollector(),
});

const run = await engine.execute(workflow, { mode: 'manual', triggerPayload: { hello: 'world' } });
```

## Capabilities

- Topological DAG execution with branch routing by output port
- Retries with configurable exponential backoff
- Per-node timeout and `AbortSignal` cancellation
- Deterministic `dry_run` mode (validates graph, parameters, credentials, and model policy without side effects)
- Replay from any node using prior run outputs
- Server-side model policy enforcement with audit logging
- Prometheus metrics and OpenTelemetry-compatible tracing hooks
