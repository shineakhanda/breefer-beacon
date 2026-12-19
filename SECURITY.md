# Security Policy

## Reporting a Vulnerability

Please report security vulnerabilities privately rather than opening a public GitHub issue:

- Email: `security@breefer-beacon.example` (replace with your maintainer security inbox upon repository hosting setup)
- Include: affected package/endpoint, reproduction steps, and impact assessment.

We acknowledge reports within 48 hours and target remediation patches for critical issues within 7 days.

## Security Architecture

- **Secrets at Rest**: All credentials use AES-256-GCM envelope encryption (`EnvelopeSecretStore`). A fresh 256-bit DEK is generated per credential and wrapped by `BREEFER_MASTER_KEY`.
- **Log & History Redaction**: `redactSecrets()` scrubs known credential values and sensitive key names before logs or run outputs are serialized.
- **SSRF Protection**: `packages/nodes/http-request` denies `localhost`, `.local`, `.internal`, and private/link-local/loopback IPv4 & IPv6 addresses unless explicitly allowed via `BREEFER_HTTP_ALLOWLIST` or `BREEFER_HTTP_ALLOW_PRIVATE=true`.
- **CSRF & Rate Limiting**: Mutating requests validate browser `Origin` headers against `BREEFER_CORS_ORIGIN` and are protected by `@fastify/rate-limit`.
- **Code Execution Sandboxing**: Any future code-running nodes must execute in isolated worker threads or V8 isolates with strict CPU/memory/network limits.
- **Optional Web-Chat Bridges**: Off by default, shipped outside core in `plugins/*`, and require explicit admin enablement plus compliance notice acceptance.
