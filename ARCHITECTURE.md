# Architecture Overview

Breefer Beacon is organized as a strict dependency-layered TypeScript monorepo where core domain logic and the execution engine depend exclusively on port interfaces rather than concrete databases, queues, or HTTP frameworks.

## Package Boundaries

```mermaid
flowchart TD
  WEB["@breefer/web (React + Vite UI)"] -->|HTTP + SSE| SRV["@breefer/server (Fastify API)"]
  SRV --> ENG["@breefer/engine"]
  SRV --> CORE["@breefer/core"]
  SRV --> SDK["@breefer/sdk"]
  SRV --> NODES["@breefer/node-*"]
  SRV --> PROV["@breefer/provider-*"]
  ENG --> CORE
  ENG --> SDK
  NODES --> CORE
  NODES --> SDK
  PROV --> CORE
  PROV --> SDK
  SDK --> CORE
```

Rule enforced by ESLint (`import-x/no-cycle` & `no-restricted-imports`):

- No circular dependencies anywhere in the workspace.
- Node packages (`packages/nodes/*`) cannot import from each other; shared logic lives in `@breefer/core`.

## Request & Execution Flow

```mermaid
sequenceDiagram
  participant UI as Web Editor
  participant API as Fastify Server
  participant Q as JobQueue
  participant ENG as WorkflowEngine
  participant SEC as EnvelopeSecretStore
  participant POL as PolicyEvaluator
  participant LLM as GeminiAdapter

  UI->>API: POST /api/workflows/:id/run
  API->>Q: enqueueRun(runId, correlationId)
  API-->>UI: 202 { runId, correlationId }
  UI->>API: GET /api/runs/:runId/stream (SSE)
  Q->>ENG: execute(workflow, options)
  ENG->>SEC: decryptForExecution(credentialId)
  ENG->>POL: evaluateModelPolicy(provider, model, workflowId)
  ENG->>LLM: stream(request, signal)
  LLM-->>ENG: token delta chunks
  ENG-->>UI: SSE node:stream + node:completed
  ENG->>API: persist ExecutionRun (secrets redacted)
```

## Security Boundaries

1. **Credentials**: AES-256-GCM envelope encryption (per-credential DEK wrapped by `BREEFER_MASTER_KEY`). Secrets are write-only in the API and automatically redacted by `redactSecrets()` before writing logs or `ExecutionRun` history.
2. **Model Policy**: Evaluated server-side inside `WorkflowEngine` on both `dry_run` and active executions, with denials persisted to `audit_logs`.
3. **SSRF Protection**: Outbound HTTP nodes resolve hostnames and block private/loopback/link-local IPv4 and IPv6 ranges by default.
