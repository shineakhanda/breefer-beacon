# `@breefer/server`

Fastify HTTP API, SQLite persistence adapter, envelope-encrypted secret store, YAML model policy repository, and execution worker wiring for Breefer Beacon.

## Endpoints

- `GET /api/health` — liveness & version check
- `GET /api/metrics` — Prometheus metrics exposition
- `GET /api/catalog/nodes | providers | credentials` — node & model catalog with policy status
- `GET /api/templates`, `POST /api/templates/:id/create` — Discover workflow template gallery and instantiation
- `GET/POST/PUT/DELETE /api/workflows` — workflow CRUD, `/export` YAML, `/import` YAML (auto-detects n8n), `/import-n8n`, `/versions`, `/rollback`, `/:id/run`
- `GET/POST/PUT/DELETE /api/custom-nodes` — custom JavaScript node CRUD, `POST /api/custom-nodes/test`
- `POST /api/workflows/:id/run` — trigger manual, dry-run, or node replay
- `GET /api/runs`, `GET /api/runs/:id`, `GET /api/runs/:id/stream` (SSE), `POST /api/runs/:id/cancel`
- `GET/POST/DELETE /api/credentials`, `POST /api/credentials/:id/test`
- `GET/PUT /api/policies/models`, `GET /api/audit-logs`, `GET /api/analytics/costs`
- Background `WorkflowScheduler` executes `breefer.scheduleTrigger` nodes (disable with `BREEFER_SCHEDULER_ENABLED=false`).
