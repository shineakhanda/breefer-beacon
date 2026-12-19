import { BeaconError, interpolateTemplate } from '@breefer/core';
import { defineNode, type NodeDefinition } from '@breefer/sdk';

function getByPath(obj: Record<string, unknown>, path: string): unknown {
  const parts = path
    .split('.')
    .map((p) => p.trim())
    .filter(Boolean);
  let cur: unknown = obj;
  for (const part of parts) {
    if (cur === null || typeof cur !== 'object') return undefined;
    cur = (cur as Record<string, unknown>)[part];
  }
  return cur;
}

export const loopForEachNode: NodeDefinition = defineNode({
  id: 'breefer.loopForEach',
  name: 'For Each (Loop)',
  version: '1.0.0',
  category: 'Logic/Flow',
  icon: 'repeat',
  description: 'Maps over an array field with a max-iteration guard.',
  inputs: [{ name: 'main', type: 'json' }],
  outputs: [{ name: 'main', type: 'json' }],
  parameters: [
    {
      name: 'itemsPath',
      label: 'Array Field Path',
      type: 'string',
      required: true,
      defaultValue: 'items',
      ui: { placeholder: 'items or data.results' },
    },
    {
      name: 'itemTemplate',
      label: 'Per-Item Template',
      type: 'string',
      required: true,
      defaultValue: '{{item}}',
      ui: {
        supportsTemplates: true,
        helpText: 'Use {{item}} or {{item.field}} and {{index}}.',
      },
    },
    {
      name: 'maxIterations',
      label: 'Max Iterations Guard',
      type: 'number',
      required: true,
      defaultValue: 100,
      validation: { min: 1, max: 1000 },
    },
  ],
  credentials: [],
  examples: [
    {
      name: 'Format List Items',
      workflow: {
        nodes: [
          {
            id: 'loop-1',
            type: 'breefer.loopForEach',
            name: 'For Each',
            position: { x: 260, y: 120 },
            parameters: {
              itemsPath: 'items',
              itemTemplate: '{{index}}: {{item}}',
              maxIterations: 50,
            },
          },
        ],
        edges: [],
      },
    },
  ],
  async execute(context) {
    const itemsPath =
      typeof context.parameters['itemsPath'] === 'string'
        ? context.parameters['itemsPath']
        : 'items';
    const template =
      typeof context.parameters['itemTemplate'] === 'string'
        ? context.parameters['itemTemplate']
        : '{{item}}';
    const maxIterations = Number(context.parameters['maxIterations'] ?? 100);

    const rawItems = getByPath(context.input, itemsPath);
    if (!Array.isArray(rawItems)) {
      throw new BeaconError({
        code: 'LOOP_ITEMS_NOT_ARRAY',
        category: 'validation',
        message: `Field "${itemsPath}" is not an array.`,
        fixHint: 'Point itemsPath to an array field in the upstream node output.',
      });
    }

    if (rawItems.length > maxIterations) {
      throw new BeaconError({
        code: 'LOOP_MAX_ITERATIONS_EXCEEDED',
        category: 'validation',
        message: `Array length (${rawItems.length}) exceeds maxIterations guard (${maxIterations}).`,
        fixHint: 'Increase maxIterations (up to 1000) or slice the input array.',
      });
    }

    const results = rawItems.map((item, index) => {
      if (context.signal.aborted) {
        throw new BeaconError({
          code: 'LOOP_CANCELLED',
          category: 'cancelled',
          message: 'Loop execution was cancelled.',
          fixHint: 'Re-run when ready.',
        });
      }
      return interpolateTemplate(template, { item, index, input: context.input });
    });

    context.reportProgress(100, `Processed ${results.length} items`);
    return {
      port: 'main',
      data: {
        count: results.length,
        results,
      },
    };
  },
});

export default loopForEachNode;
