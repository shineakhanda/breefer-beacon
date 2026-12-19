import { defineNode, type NodeDefinition } from '@breefer/sdk';

export const manualTriggerNode: NodeDefinition = defineNode({
  id: 'breefer.manualTrigger',
  name: 'Manual Trigger',
  version: '1.0.0',
  category: 'Triggers',
  icon: 'play',
  description: 'Starts a workflow manually with an optional JSON payload.',
  inputs: [],
  outputs: [
    {
      name: 'main',
      type: 'json',
      description: 'Emits the trigger payload merged with runtime inputs.',
    },
  ],
  parameters: [
    {
      name: 'defaultPayload',
      label: 'Default Payload (JSON)',
      type: 'json',
      required: false,
      defaultValue: { topic: 'Quarterly engineering status summary' },
      ui: {
        helpText: 'Merged with any runtime payload passed when clicking Run.',
        rows: 4,
      },
    },
  ],
  credentials: [],
  examples: [
    {
      name: 'Manual JSON Trigger',
      description: 'Starts a workflow with a topic payload.',
      workflow: {
        nodes: [
          {
            id: 'trigger-1',
            type: 'breefer.manualTrigger',
            name: 'Manual Trigger',
            position: { x: 80, y: 140 },
            parameters: { defaultPayload: { topic: 'Release checklist' } },
          },
        ],
        edges: [],
      },
    },
  ],
  async execute(context) {
    const rawDefault = context.parameters['defaultPayload'];
    const basePayload =
      rawDefault && typeof rawDefault === 'object' && !Array.isArray(rawDefault)
        ? (rawDefault as Record<string, unknown>)
        : {};

    context.reportProgress(100, 'Manual trigger fired');

    return {
      port: 'main',
      data: {
        ...basePayload,
        ...context.input,
        triggeredAt: new Date().toISOString(),
        correlationId: context.correlationId,
      },
    };
  },
});

export default manualTriggerNode;
