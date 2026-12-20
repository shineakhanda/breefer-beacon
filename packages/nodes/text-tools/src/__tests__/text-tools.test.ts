import { describe, expect, it } from 'vitest';
import { createLogger } from '@breefer/core';
import type { NodeDefinition } from '@breefer/sdk';
import { csvNode, dateTimeNode, hashNode, regexExtractNode } from '../index.js';

async function run(
  node: NodeDefinition,
  input: Record<string, unknown>,
  parameters: Record<string, unknown>,
  credentials: Record<string, string> = {},
) {
  return node.execute({
    runId: 'run-1',
    workflowId: 'wf-1',
    nodeId: 'node-1',
    correlationId: 'corr-1',
    input,
    parameters,
    credentials,
    signal: new AbortController().signal,
    logger: createLogger({ service: 'test' }, { sink: () => {} }),
    reportProgress: () => {},
    emitStreamChunk: () => {},
    getProvider: () => {
      throw new Error('no providers in unit test');
    },
    assertModelAllowed: async () => {},
    recordTokenUsage: () => {},
  });
}

describe('@breefer/node-text-tools', () => {
  it('dateTime adds durations and formats ISO/UTC values', async () => {
    const result = await run(
      dateTimeNode,
      { timestamp: '2026-01-01T00:00:00.000Z' },
      {
        operation: 'add',
        inputField: 'timestamp',
        amount: 90,
        unit: 'minutes',
        formatStyle: 'iso',
      },
    );
    expect(result.data['iso']).toBe('2026-01-01T01:30:00.000Z');
    expect(result.data['timestamp']).toBe(Date.parse('2026-01-01T01:30:00.000Z'));

    const formatted = await run(
      dateTimeNode,
      { timestamp: '2026-01-01T00:00:00.000Z' },
      {
        operation: 'format',
        inputField: 'timestamp',
        formatStyle: 'date',
        timeZone: 'UTC',
        locale: 'en-US',
      },
    );
    expect(String(formatted.data['formatted'])).toMatch(/Jan/);
  });

  it('hash computes SHA-256, HMAC, Base64 and UUID', async () => {
    const sha = await run(
      hashNode,
      { text: 'hello' },
      { operation: 'sha256', value: '{{input.text}}' },
    );
    expect(sha.data['result']).toBe(
      '2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824',
    );

    const hmac = await run(
      hashNode,
      { text: 'hello' },
      { operation: 'hmac_sha256', value: '{{input.text}}' },
      { token: 'secret' },
    );
    expect(typeof hmac.data['result']).toBe('string');
    expect(String(hmac.data['result'])).toHaveLength(64);

    const base64 = await run(
      hashNode,
      { text: 'hello' },
      { operation: 'base64_encode', value: '{{input.text}}' },
    );
    expect(base64.data['result']).toBe('aGVsbG8=');
    const decoded = await run(
      hashNode,
      {},
      { operation: 'base64_decode', value: '{{input.none}}' },
    );
    expect(decoded.data['result']).toBe('');

    const uuid = await run(hashNode, {}, { operation: 'uuid', value: '' });
    expect(String(uuid.data['result'])).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('regex extracts named groups, all matches, and replaces text', async () => {
    const all = await run(
      regexExtractNode,
      { text: 'Tickets AB-12 and CD-345 are open' },
      { mode: 'match_all', value: '{{input.text}}', pattern: '[A-Z]{2}-\\d+', flags: 'g' },
    );
    expect(all.data['matches']).toEqual(['AB-12', 'CD-345']);
    expect(all.data['matched']).toBe(true);

    const named = await run(
      regexExtractNode,
      { text: 'order 42' },
      { mode: 'match', value: '{{input.text}}', pattern: 'order (?<id>\\d+)', flags: '' },
    );
    expect((named.data['namedGroups'] as Record<string, string>)['id']).toBe('42');

    const replaced = await run(
      regexExtractNode,
      { text: 'cat dog' },
      {
        mode: 'replace',
        value: '{{input.text}}',
        pattern: '(\\w+)',
        flags: 'g',
        replacement: '$1!',
      },
    );
    expect(replaced.data['result']).toBe('cat! dog!');
  });

  it('csv parses quoted values and round-trips generated CSV', async () => {
    const parsed = await run(
      csvNode,
      { csv: 'name,note\n"Ada","likes ""code"""\nGrace,"line1\nline2"' },
      { operation: 'parse', inputField: 'csv', itemsField: 'items', hasHeader: true },
    );
    const items = parsed.data['items'] as Array<Record<string, string>>;
    expect(items).toEqual([
      { name: 'Ada', note: 'likes "code"' },
      { name: 'Grace', note: 'line1\nline2' },
    ]);

    const stringified = await run(
      csvNode,
      { items },
      { operation: 'stringify', itemsField: 'items', delimiter: ',', hasHeader: true },
    );
    expect(String(stringified.data['csv'])).toContain('"likes ""code"""');
    expect(parsed.data['count']).toBe(2);
  });
});
