# Contributing to Breefer Beacon

Welcome! Breefer Beacon is designed so an engineer can read, run, fix, and extend the codebase on day one.

## Prerequisites

- Node.js 22+ (tested on Node 26)
- pnpm 10+

## Local Setup

```bash
cp .env.example .env
pnpm install
pnpm build
pnpm test
```

Run API and Web UI in separate terminals:

```bash
pnpm dev:server
pnpm dev:web
```

## Conventions

- **TypeScript Strict Mode**: `no-explicit-any` is an error across all packages.
- **No Circular Imports**: Enforced via `eslint-plugin-import-x`.
- **Node Isolation**: Nodes in `packages/nodes/*` must never import another node. Put shared utilities in `packages/core`.
- **No Hard-Coded UI Strings**: Add all new UI copy to `locales/en.json` using ICU MessageFormat.
- **Documentation**: Every package and node requires a `README.md` with purpose and usage examples.
- **Conventional Commits**: Use `feat:`, `fix:`, `docs:`, `refactor:`, `test:`, `chore:`.

## Verification Commands

```bash
pnpm typecheck
pnpm lint
pnpm format:check
pnpm test
pnpm docs:catalog
```

## Pull Request Checklist

- [ ] Code builds cleanly (`pnpm build`)
- [ ] Unit and integration tests added/updated and passing (`pnpm test`)
- [ ] Linting and typechecking pass (`pnpm lint && pnpm typecheck`)
- [ ] New UI strings added to `locales/en.json`
- [ ] Relevant `README.md` and ADR (if architectural) updated
- [ ] Regenerated `docs/node-catalog.md` via `pnpm docs:catalog` if nodes changed
