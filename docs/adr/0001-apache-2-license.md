# ADR-0001: Adopt Apache-2.0 Open Source License

- **Status**: Accepted
- **Date**: 2026-12-07

## Context

Breefer Beacon is an open-source, self-hosted workflow automation platform targeting technical operators, small teams, and external contributors who may embed or extend nodes and providers internally.

## Decision

License the core monorepo under the **Apache License 2.0**.

## Alternatives Considered

- **AGPL-3.0**: Prevents proprietary hosted forks without source disclosure, but creates friction for corporate self-hosted adoption and enterprise legal review.
- **MIT**: Maximally permissive, but lacks the explicit patent grant and retaliation clause provided by Apache-2.0.

## Consequences

- Frictionless adoption for self-hosted teams and contributors.
- Explicit patent protection for both contributors and users.
- Optional third-party or enterprise extensions can live in separate plugin packages cleanly.
