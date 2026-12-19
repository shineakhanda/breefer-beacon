# ADR-0002: SQLite Default Storage with Repository Interfaces for PostgreSQL

- **Status**: Accepted
- **Date**: 2026-12-07

## Context

Self-hosted operators want `docker compose up` or a local single-process install to work immediately with zero external database setup, while larger teams need PostgreSQL + Redis/BullMQ for horizontal worker scaling.

## Decision

Define all persistence (`WorkflowRepository`, `RunRepository`, `CredentialRepository`, `AuditLogRepository`) and queueing (`JobQueue`) behind interfaces in `@breefer/core`. Ship a zero-native-dependency SQLite adapter using Node's built-in `node:sqlite` (`DatabaseSync`) plus an `InMemoryJobQueue` as the default single-node runtime, and add PostgreSQL + BullMQ adapters behind the same ports.

## Alternatives Considered

- **PostgreSQL-only**: Increases onboarding friction for local development and single-user installs.
- **Prisma/TypeORM heavy abstraction**: Adds build-step code generation and obscures SQL queries for new contributors.

## Consequences

- Zero-dependency local startup on Node 22+ across Windows, macOS, and Linux.
- Multi-worker production deployments must configure `BREEFER_DB_DRIVER=postgres` and `BREEFER_QUEUE_DRIVER=redis` once horizontal scaling is required.
