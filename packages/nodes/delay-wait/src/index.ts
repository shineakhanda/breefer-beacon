import { BeaconError } from '@breefer/core';
import { defineNode, type NodeDefinition } from '@breefer/sdk';

export const delayWaitNode: NodeDefinition = defineNode({
  id: 'breefer.delayWait',
  name: 'Wait / Delay',
  version: '1.0.0',
  category: 'Logic/Flow',
  icon: 'clock',
  description: 'Pauses execution for a specified duration in milliseconds (cancellable).',
  inputs: [{ name: 'main', type: 'json' }],
  outputs: [{ name: 'main', type: 'json' }],
  parameters: [
    {
      name: 'delayMs',
      label: 'Delay (ms)',
      type: 'number',
      required: true,
      defaultValue: 1000,
      validation: { min: 10, max: 300_000 },
    },
  ],
  credentials: [],
  examples: [
    {
      name: 'Wait 1 Second',
      workflow: {
        nodes: [
          {
            id: 'wait-1',
            type: 'breefer.delayWait',
            name: 'Wait 1s',
            position: { x: 260, y: 120 },
            parameters: { delayMs: 1000 },
          },
        ],
        edges: [],
      },
    },
  ],
  async execute(context) {
    const delayMs = Number(context.parameters['delayMs'] ?? 1000);
    context.reportProgress(10, `Waiting ${delayMs}ms`);

    await new Promise<void>((resolve, reject) => {
      if (context.signal.aborted) {
        reject(
          new BeaconError({
            code: 'WAIT_CANCELLED',
            category: 'cancelled',
            message: 'Wait node was cancelled.',
            fixHint: 'Re-run the workflow if cancellation was unintentional.',
          }),
        );
        return;
      }

      const timer = setTimeout(() => {
        context.signal.removeEventListener('abort', onAbort);
        resolve();
      }, delayMs);

      const onAbort = () => {
        clearTimeout(timer);
        reject(
          new BeaconError({
            code: 'WAIT_CANCELLED',
            category: 'cancelled',
            message: 'Wait node was cancelled during delay.',
            fixHint: 'Re-run the workflow if cancellation was unintentional.',
          }),
        );
      };

      context.signal.addEventListener('abort', onAbort, { once: true });
    });

    context.reportProgress(100, 'Delay complete');
    return { port: 'main', data: { ...context.input, waitedMs: delayMs } };
  },
});

export default delayWaitNode;
