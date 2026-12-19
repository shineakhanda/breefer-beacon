import { interpolateTemplate } from '@breefer/core';
import { defineNode, type NodeDefinition } from '@breefer/sdk';

export const switchRouterNode: NodeDefinition = defineNode({
  id: 'breefer.switchRouter',
  name: 'Switch Router',
  version: '1.0.0',
  category: 'Logic/Flow',
  icon: 'shuffle',
  description: 'Routes execution to case1, case2, case3, or default based on a field value.',
  inputs: [{ name: 'main', type: 'json' }],
  outputs: [
    { name: 'case1', type: 'json' },
    { name: 'case2', type: 'json' },
    { name: 'case3', type: 'json' },
    { name: 'default', type: 'json' },
  ],
  parameters: [
    {
      name: 'expression',
      label: 'Value Expression',
      type: 'string',
      required: true,
      defaultValue: '{{input.type}}',
      ui: { supportsTemplates: true },
    },
    {
      name: 'case1Value',
      label: 'Case 1 Match',
      type: 'string',
      required: false,
      defaultValue: '',
    },
    {
      name: 'case2Value',
      label: 'Case 2 Match',
      type: 'string',
      required: false,
      defaultValue: '',
    },
    {
      name: 'case3Value',
      label: 'Case 3 Match',
      type: 'string',
      required: false,
      defaultValue: '',
    },
  ],
  credentials: [],
  examples: [
    {
      name: 'Route by Event Type',
      workflow: {
        nodes: [
          {
            id: 'sw-1',
            type: 'breefer.switchRouter',
            name: 'Switch Event',
            position: { x: 260, y: 120 },
            parameters: {
              expression: '{{input.type}}',
              case1Value: 'alert',
              case2Value: 'report',
              case3Value: 'audit',
            },
          },
        ],
        edges: [],
      },
    },
  ],
  async execute(context) {
    const expr =
      typeof context.parameters['expression'] === 'string' ? context.parameters['expression'] : '';
    const resolved = interpolateTemplate(expr, { input: context.input });

    const c1 =
      typeof context.parameters['case1Value'] === 'string' ? context.parameters['case1Value'] : '';
    const c2 =
      typeof context.parameters['case2Value'] === 'string' ? context.parameters['case2Value'] : '';
    const c3 =
      typeof context.parameters['case3Value'] === 'string' ? context.parameters['case3Value'] : '';

    let port = 'default';
    if (c1 && resolved === c1) port = 'case1';
    else if (c2 && resolved === c2) port = 'case2';
    else if (c3 && resolved === c3) port = 'case3';

    context.reportProgress(100, `Matched port "${port}"`);
    return { port, data: { ...context.input, matchedBranch: port } };
  },
});

export default switchRouterNode;
