import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createLogger } from '@breefer/core';
import type { NodeDefinition } from '@breefer/sdk';
import { createFileReadNode, createFileWriteNode } from '../index.js';

const dirs: string[] = [];
afterEach(() => {
  while (dirs.length > 0) {
    const dir = dirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

async function run(
  node: NodeDefinition,
  input: Record<string, unknown>,
  parameters: Record<string, unknown>,
) {
  return node.execute({
    runId: 'run-1',
    workflowId: 'wf-1',
    nodeId: 'node-1',
    correlationId: 'corr-1',
    input,
    parameters,
    credentials: {},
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

describe('@breefer/node-file-tools', () => {
  it('writes, appends, and reads files inside the sandbox root', async () => {
    const baseDir = mkdtempSync(join(tmpdir(), 'breefer-files-'));
    dirs.push(baseDir);
    const writeNode = createFileWriteNode({ baseDir });
    const readNode = createFileReadNode({ baseDir });

    const first = await run(
      writeNode,
      { name: 'Ada' },
      { path: 'reports/{{input.name}}.txt', content: 'hello {{input.name}}' },
    );
    expect(first.data['written']).toBe(true);
    expect((first.data['file'] as Record<string, unknown>)['bytes']).toBe(9);

    await run(writeNode, {}, { path: 'reports/Ada.txt', content: '!', append: true });
    const read = await run(readNode, {}, { path: 'reports/Ada.txt', encoding: 'utf8' });
    expect(read.data['content']).toBe('hello Ada!');
    expect(read.data['bytes']).toBe(10);

    const base64 = await run(readNode, {}, { path: 'reports/Ada.txt', encoding: 'base64' });
    expect(base64.data['content']).toBe(Buffer.from('hello Ada!').toString('base64'));
  });

  it('blocks path traversal and absolute paths', async () => {
    const baseDir = mkdtempSync(join(tmpdir(), 'breefer-files-'));
    dirs.push(baseDir);
    const readNode = createFileReadNode({ baseDir });
    const writeNode = createFileWriteNode({ baseDir });

    await expect(run(readNode, {}, { path: '../secret.txt' })).rejects.toThrow(/outside/i);
    await expect(run(writeNode, {}, { path: '/etc/passwd', content: 'x' })).rejects.toThrow(
      /relative/i,
    );
    await expect(run(readNode, {}, { path: 'missing.txt' })).rejects.toThrow(/not found/i);
  });
});
