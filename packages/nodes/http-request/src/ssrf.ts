import { lookup } from 'node:dns/promises';
import net from 'node:net';
import { BeaconError } from '@breefer/core';

function isPrivateIp(ip: string): boolean {
  const normalized = ip.toLowerCase();
  if (normalized === '::1' || normalized === '::') {
    return true;
  }
  if (normalized.startsWith('::ffff:')) {
    return isPrivateIp(normalized.slice(7));
  }
  if (net.isIPv6(normalized)) {
    return (
      normalized.startsWith('fc') ||
      normalized.startsWith('fd') ||
      normalized.startsWith('fe8') ||
      normalized.startsWith('fe9') ||
      normalized.startsWith('fea') ||
      normalized.startsWith('feb')
    );
  }
  if (!net.isIPv4(normalized)) {
    return true;
  }

  const octets = normalized.split('.').map(Number);
  const a = octets[0] ?? 0;
  const b = octets[1] ?? 0;

  if (a === 10 || a === 127 || a === 0) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  return false;
}

export interface SsrfPolicyOptions {
  allowPrivate?: boolean;
  allowlist?: string[];
  dnsLookup?: (hostname: string) => Promise<Array<{ address: string }>>;
}

export async function assertSafeOutboundUrl(
  rawUrl: string,
  options: SsrfPolicyOptions = {},
): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch (err) {
    throw new BeaconError({
      code: 'INVALID_URL',
      category: 'validation',
      message: `Invalid URL "${rawUrl}".`,
      fixHint: 'Provide a full URL starting with https:// or http://.',
      cause: err,
    });
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new BeaconError({
      code: 'UNSUPPORTED_URL_PROTOCOL',
      category: 'validation',
      message: `Protocol "${parsed.protocol}" is not permitted for HTTP Request nodes.`,
      fixHint: 'Use https:// or http:// URLs only.',
    });
  }

  const allowPrivate = options.allowPrivate ?? process.env['BREEFER_HTTP_ALLOW_PRIVATE'] === 'true';
  if (allowPrivate) {
    return parsed;
  }

  const envAllowlist = (process.env['BREEFER_HTTP_ALLOWLIST'] ?? '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  const allowlist = new Set([
    ...envAllowlist,
    ...(options.allowlist ?? []).map((s) => s.toLowerCase()),
  ]);

  const hostname = parsed.hostname.toLowerCase();
  if (allowlist.has(hostname)) {
    return parsed;
  }

  if (hostname === 'localhost' || hostname.endsWith('.local') || hostname.endsWith('.internal')) {
    throw new BeaconError({
      code: 'SSRF_BLOCKED_HOSTNAME',
      category: 'policy_denied',
      message: `Outbound request to local hostname "${hostname}" was blocked by SSRF protection.`,
      fixHint: 'Use a public host or explicitly add this host to BREEFER_HTTP_ALLOWLIST.',
    });
  }

  if (net.isIP(hostname) !== 0) {
    if (isPrivateIp(hostname)) {
      throw new BeaconError({
        code: 'SSRF_BLOCKED_PRIVATE_IP',
        category: 'policy_denied',
        message: `Outbound request to private IP "${hostname}" was blocked by SSRF protection.`,
        fixHint: 'Target a public endpoint or add the host to BREEFER_HTTP_ALLOWLIST.',
      });
    }
    return parsed;
  }

  const resolveFn =
    options.dnsLookup ?? ((host: string) => lookup(host, { all: true, verbatim: true }));
  try {
    const records = await resolveFn(hostname);
    for (const rec of records) {
      if (isPrivateIp(rec.address)) {
        throw new BeaconError({
          code: 'SSRF_BLOCKED_RESOLVED_PRIVATE_IP',
          category: 'policy_denied',
          message: `Hostname "${hostname}" resolved to private IP "${rec.address}", blocked by SSRF protection.`,
          fixHint: 'Use a public hostname or configure BREEFER_HTTP_ALLOWLIST.',
        });
      }
    }
  } catch (err) {
    if (err instanceof BeaconError) {
      throw err;
    }
    throw new BeaconError({
      code: 'DNS_RESOLUTION_FAILED',
      category: 'network',
      message: `Failed to resolve hostname "${hostname}".`,
      fixHint: 'Verify DNS connectivity and check the URL hostname.',
      retryable: true,
      cause: err,
    });
  }

  return parsed;
}
