import { interpolateTemplate } from '@breefer/core';
import { defineNode, type NodeDefinition } from '@breefer/sdk';

function evaluateCondition(left: string, operator: string, right: string): boolean {
  switch (operator) {
    case 'equals':
      return left === right;
    case 'not_equals':
      return left !== right;
    case 'contains':
      return left.includes(right);
    case 'starts_with':
      return left.startsWith(right);
    case 'gt': {
      const l = Number(left);
      const r = Number(right);
      return !Number.isNaN(l) && !Number.isNaN(r) && l > r;
    }
    case 'lt': {
      const l = Number(left);
      const r = Number(right);
      return !Number.isNaN(l) && !Number.isNaN(r) && l < r;
    }
    case 'exists':
      return left.trim().length > 0;
    default:
      return false;
  }
}

export const conditionIfNode: NodeDefinition = defineNode({
  id: 'breefer.ifCondition',
  name: 'IF Condition',
  version: '1.0.0',
  category: 'Logic/Flow',
  icon: 'git-branch',
  description: 'Routes execution down the true or false branch based on a comparison.',
  inputs: [{ name: 'main', type: 'json' }],
  outputs: [
    { name: 'true', type: 'json', description: 'Executed when condition evaluates to true.' },
    { name: 'false', type: 'json', description: 'Executed when condition evaluates to false.' },
  ],
  parameters: [
    {
      name: 'leftValue',
      label: 'Left Value (template supported)',
      type: 'string',
      required: true,
      defaultValue: '{{input.status}}',
      ui: { supportsTemplates: true, placeholder: '{{input.status}}' },
    },
    {
      name: 'operator',
      label: 'Operator',
      type: 'select',
      required: true,
      defaultValue: 'equals',
      options: [
        { label: 'Equals', value: 'equals' },
        { label: 'Not equals', value: 'not_equals' },
        { label: 'Contains', value: 'contains' },
        { label: 'Starts with', value: 'starts_with' },
        { label: 'Greater than', value: 'gt' },
        { label: 'Less than', value: 'lt' },
        { label: 'Exists (non-empty)', value: 'exists' },
      ],
    },
    {
      name: 'rightValue',
      label: 'Right Value',
      type: 'string',
      required: false,
      defaultValue: '',
      ui: { supportsTemplates: true },
    },
  ],
  credentials: [],
  examples: [
    {
      name: 'Branch on Status',
      workflow: {
        nodes: [
          {
            id: 'if-1',
            type: 'breefer.ifCondition',
            name: 'Is Priority High?',
            position: { x: 260, y: 120 },
            parameters: {
              leftValue: '{{input.priority}}',
              operator: 'equals',
              rightValue: 'high',
            },
          },
        ],
        edges: [],
      },
    },
  ],
  async execute(context) {
    const scope = { input: context.input };
    const leftRaw =
      typeof context.parameters['leftValue'] === 'string' ? context.parameters['leftValue'] : '';
    const op =
      typeof context.parameters['operator'] === 'string'
        ? context.parameters['operator']
        : 'equals';
    const rightRaw =
      typeof context.parameters['rightValue'] === 'string' ? context.parameters['rightValue'] : '';

    const left = interpolateTemplate(leftRaw, scope);
    const right = interpolateTemplate(rightRaw, scope);
    const matched = evaluateCondition(left, op, right);

    context.reportProgress(100, matched ? 'Routed to true branch' : 'Routed to false branch');

    return {
      port: matched ? 'true' : 'false',
      data: {
        ...context.input,
        conditionMatched: matched,
      },
    };
  },
});

export default conditionIfNode;
