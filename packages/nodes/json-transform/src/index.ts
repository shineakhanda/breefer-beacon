import { interpolateTemplate } from '@breefer/core';
import { defineNode, type NodeDefinition } from '@breefer/sdk';

function transformValue(val: unknown, scope: Record<string, unknown>): unknown {
  if (typeof val === 'string') {
    return interpolateTemplate(val, scope);
  }
  if (Array.isArray(val)) {
    return val.map((item) => transformValue(item, scope));
  }
  if (val && typeof val === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      out[k] = transformValue(v, scope);
    }
    return out;
  }
  return val;
}

export const jsonTransformNode: NodeDefinition = defineNode({
  id: 'breefer.jsonTransform',
  name: 'JSON Transform',
  version: '1.0.0',
  category: 'Data Transform',
  icon: 'braces',
  description: 'Builds a reshaped JSON object using {{input.*}} template mappings.',
  inputs: [{ name: 'main', type: 'json' }],
  outputs: [{ name: 'main', type: 'json' }],
  parameters: [
    {
      name: 'template',
      label: 'Output JSON Template',
      type: 'json',
      required: true,
      defaultValue: {
        summary: '{{input.text}}',
        sourceCorrelation: '{{input.correlationId}}',
      },
      ui: {
        rows: 5,
        supportsTemplates: true,
        helpText: 'Use {{input.field}} inside string values to map upstream fields.',
      },
    },
  ],
  credentials: [],
  examples: [
    {
      name: 'Reshape API Response',
      workflow: {
        nodes: [
          {
            id: 'tx-1',
            type: 'breefer.jsonTransform',
            name: 'Map Output',
            position: { x: 260, y: 120 },
            parameters: { template: { title: '{{input.name}}', id: '{{input.id}}' } },
          },
        ],
        edges: [],
      },
    },
  ],
  async execute(context) {
    const rawTemplate = context.parameters['template'];
    const result = transformValue(rawTemplate, { input: context.input });
    const data =
      result && typeof result === 'object' && !Array.isArray(result)
        ? (result as Record<string, unknown>)
        : { value: result };
    context.reportProgress(100, 'JSON transformed');
    return { port: 'main', data };
  },
});

export default jsonTransformNode;
