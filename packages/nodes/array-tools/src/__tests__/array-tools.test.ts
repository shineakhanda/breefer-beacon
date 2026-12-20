import { describe, expect, it } from 'vitest';
import { createLogger } from '@breefer/core';
import type { NodeDefinition } from '@breefer/sdk';
import {
  aggregateItemsNode,
  editFieldsNode,
  filterItemsNode,
  sortItemsNode,
  splitOutNode,
} from '../index.js';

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

describe('@breefer/node-array-tools', () => {
  it('editFields applies templates, preserves input, and removes requested fields', async () => {
    const result = await run(
      editFieldsNode,
      { name: 'Ada', legacy: true },
      {
        fields: { greeting: 'Hello {{input.name}}', nested: { count: 2 } },
        keepInput: true,
        removeFields: 'legacy',
      },
    );
    expect(result.data).toEqual({
      name: 'Ada',
      greeting: 'Hello Ada',
      nested: { count: 2 },
    });
  });

  it('filterItems supports all/any conditions and numeric comparisons', async () => {
    const result = await run(
      filterItemsNode,
      {
        items: [
          { team: 'a', score: 91, status: 'active' },
          { team: 'b', score: 50, status: 'active' },
          { team: 'a', score: 84, status: 'paused' },
        ],
      },
      {
        itemsField: 'items',
        conditions: [
          { field: 'score', operator: 'gte', value: 80 },
          { field: 'status', operator: 'equals', value: 'active' },
        ],
        matchMode: 'all',
      },
    );
    expect(result.data['itemCount']).toBe(1);
    expect((result.data['items'] as Array<Record<string, unknown>>)[0]?.['team']).toBe('a');
  });

  it('sortItems sorts descending by field and applies limit', async () => {
    const result = await run(
      sortItemsNode,
      {
        items: [
          { name: 'b', score: 10 },
          { name: 'a', score: 30 },
          { name: 'c', score: 20 },
        ],
      },
      { itemsField: 'items', field: 'score', direction: 'desc', limit: 2 },
    );
    const items = result.data['items'] as Array<Record<string, unknown>>;
    expect(items.map((item) => item['name'])).toEqual(['a', 'c']);
  });

  it('aggregateItems groups and computes sum, avg, count, distinct_count and collect', async () => {
    const result = await run(
      aggregateItemsNode,
      {
        items: [
          { team: 'core', score: 10, tag: 'x' },
          { team: 'core', score: 20, tag: 'y' },
          { team: 'ops', score: 5, tag: 'x' },
        ],
      },
      {
        itemsField: 'items',
        groupBy: 'team',
        aggregations: [
          { operation: 'count', alias: 'count' },
          { operation: 'sum', field: 'score', alias: 'total' },
          { operation: 'avg', field: 'score', alias: 'avg' },
          { operation: 'distinct_count', field: 'tag', alias: 'tags' },
          { operation: 'collect', field: 'tag', alias: 'allTags' },
        ],
      },
    );
    const groups = result.data['groups'] as Array<Record<string, unknown>>;
    const core = groups.find((group) => group['key'] === 'core');
    expect(core).toMatchObject({ count: 2, total: 30, avg: 15, tags: 2 });
    expect(core?.['allTags']).toEqual(['x', 'y']);
    const ops = groups.find((group) => group['key'] === 'ops');
    expect(ops).toMatchObject({ count: 1, total: 5, avg: 5, tags: 1 });
  });

  it('splitOut normalizes nested arrays and preserves other fields', async () => {
    const result = await run(
      splitOutNode,
      { data: { results: [{ id: 1 }, { id: 2 }] }, source: 'api' },
      { sourceField: 'data.results', targetField: 'items' },
    );
    expect(result.data['itemCount']).toBe(2);
    expect(result.data['source']).toBe('api');
    expect((result.data['items'] as unknown[]).length).toBe(2);
  });
});
