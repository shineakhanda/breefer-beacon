# `@breefer/node-code-eval`

Runs a short JavaScript transformation snippet inside an isolated `node:vm` context with a strict execution timeout and no access to `process`, `require`, `fetch`, or the filesystem.

> Note: `node:vm` provides defense-in-depth for trusted self-hosted operators, not a hostile multi-tenant sandbox. Do not run untrusted user code in shared multi-tenant deployments without OS/container isolation.
