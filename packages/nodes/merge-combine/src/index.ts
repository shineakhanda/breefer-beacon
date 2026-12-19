import { defineNode, type NodeDefinition } from '@breefer/sdk';

export const mergeCombineNode: NodeDefinition = defineNode({
  id: 'breefer.mergeCombine',
  name: 'Merge Branches',
  version: '1.0.0',
  category: 'Logic/Flow',
  icon: 'git-merge',
  description: 'Combines incoming branch payloads into a single object.',
  inputs: [{ name: 'main', type: 'json' }],
  outputs: [{ name: 'main', type: 'json' }],
  parameters: [
    {
      name: 'mode',
      label: 'Merge Mode',
      type: 'select',
      required: true,
      defaultValue: 'shallow',
      options: [
        { label: 'Shallow flatten', value: 'shallow' },
        { label: 'Keep keyed by source node', value: 'keyed' },
      ],
    },
  ],
  credentials: [],
  examples: [
    {
      name: 'Merge Two Branches',
      workflow: {
        nodes: [
          {
            id: 'merge-1',
            type: 'breefer.mergeCombine',
            name: 'Merge',
            position: { x: 520, y: 120 },
            parameters: { mode: 'shallow' },
          },
        ],
        edges: [],
      },
    },
  ],
  async execute(context) {
    const mode =
      typeof context.parameters['mode'] === 'string' ? context.parameters['mode'] : 'shallow';
    let data: Record<string, unknown>;

    if (mode === 'keyed') {
      data = { ...context.input };
    } else {
      const merged: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(context.input)) {
        if (v && typeof v === 'object' && !Array.isArray(v)) {
          Object.assign(merged, v as Record<string, unknown>);
        } else {
          merged[k] = v;
        }
      }
      data = merged;
    }

    context.reportProgress(100, 'Branches merged');
    return { port: 'main', data };
  },
});

export default mergeCombineNode;
