import { defineNode, type NodeDefinition } from '@breefer/sdk';

export const scheduleTriggerNode: NodeDefinition = defineNode({
  id: 'breefer.scheduleTrigger',
  name: 'Schedule Trigger',
  version: '1.0.0',
  category: 'Triggers',
  icon: 'calendar',
  description:
    'Starts a workflow automatically on a recurring interval managed by the Breefer scheduler.',
  inputs: [],
  outputs: [
    {
      name: 'main',
      type: 'json',
      description: 'Emits scheduledAt, intervalSeconds, and the triggering nodeId.',
    },
  ],
  parameters: [
    {
      name: 'intervalSeconds',
      label: 'Interval (seconds)',
      type: 'number',
      required: true,
      defaultValue: 300,
      validation: { min: 5, max: 604_800 },
      ui: {
        helpText:
          'How often this workflow fires while the server is running. Minimum 5 seconds, maximum 7 days.',
      },
    },
    {
      name: 'runOnStart',
      label: 'Run immediately on server start',
      type: 'boolean',
      required: false,
      defaultValue: false,
      ui: {
        helpText: 'When enabled, the workflow fires once as soon as the scheduler sees it.',
      },
    },
  ],
  credentials: [],
  examples: [
    {
      name: 'Every 5 Minutes',
      description: 'Runs the workflow every 300 seconds.',
      workflow: {
        nodes: [
          {
            id: 'schedule-1',
            type: 'breefer.scheduleTrigger',
            name: 'Schedule Trigger',
            position: { x: 80, y: 140 },
            parameters: { intervalSeconds: 300, runOnStart: false },
          },
        ],
        edges: [],
      },
    },
  ],
  async execute(context) {
    const intervalSeconds = Number(context.parameters['intervalSeconds'] ?? 300);
    context.reportProgress(100, 'Schedule trigger fired');
    return {
      port: 'main',
      data: {
        ...context.input,
        scheduledAt: new Date().toISOString(),
        intervalSeconds,
        correlationId: context.correlationId,
      },
    };
  },
});

export default scheduleTriggerNode;
