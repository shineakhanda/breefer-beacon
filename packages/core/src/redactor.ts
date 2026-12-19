const SENSITIVE_KEY_PATTERN =
  /^(api[-_]?key|secret|token|password|passwd|authorization|cookie|private[-_]?key|master[-_]?key)$/i;

export function maskSecretValue(value: string): string {
  if (value.length <= 4) {
    return '****';
  }
  if (value.length <= 10) {
    return `${value.slice(0, 2)}****`;
  }
  return `${value.slice(0, 4)}...${value.slice(-4)}`;
}

/**
 * Recursively clones an unknown value and redacts any known raw secret strings
 * or values stored under sensitive key names.
 */
export function redactSecrets(value: unknown, knownSecrets: readonly string[] = []): unknown {
  const nonEmptySecrets = knownSecrets.filter((s) => s.length >= 4);

  const scrubString = (str: string): string => {
    let out = str;
    for (const secret of nonEmptySecrets) {
      if (out.includes(secret)) {
        out = out.split(secret).join('[REDACTED]');
      }
    }
    return out;
  };

  const walk = (node: unknown, seen: WeakSet<object>): unknown => {
    if (typeof node === 'string') {
      return scrubString(node);
    }
    if (node === null || typeof node !== 'object') {
      return node;
    }
    if (seen.has(node)) {
      return '[Circular]';
    }
    seen.add(node);

    if (Array.isArray(node)) {
      return node.map((item) => walk(item, seen));
    }

    const result: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(node as Record<string, unknown>)) {
      if (SENSITIVE_KEY_PATTERN.test(key) && typeof val === 'string' && val.length > 0) {
        result[key] = '[REDACTED]';
      } else {
        result[key] = walk(val, seen);
      }
    }
    return result;
  };

  return walk(value, new WeakSet<object>());
}
