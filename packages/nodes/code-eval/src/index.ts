import vm from 'node:vm';
import { BeaconError } from '@breefer/core';
import { defineNode, type NodeDefinition } from '@breefer/sdk';

export const codeEvalNode: NodeDefinition = defineNode({
  id: 'breefer.codeEval',
  name: 'Code (JS)',
  version: '1.0.0',
  category: 'Utility',
  icon: 'code',
  description: 'Transforms input JSON using a timeout-bounded JavaScript expression.',
  inputs: [{ name: 'main', type: 'json' }],
  outputs: [{ name: 'main', type: 'json' }],
  parameters: [
    {
      name: 'code',
      label: 'JavaScript Code',
      type: 'textarea',
      required: true,
      defaultValue: 'return { ...input, processed: true };',
      ui: {
        rows: 5,
        helpText: 'Receives frozen `input` object. Return a JSON-serializable object.',
      },
    },
    {
      name: 'timeoutMs',
      label: 'Execution Timeout (ms)',
      type: 'number',
      required: false,
      defaultValue: 500,
      validation: { min: 50, max: 5000 },
    },
  ],
  credentials: [],
  examples: [
    {
      name: 'Compute Total',
      workflow: {
        nodes: [
          {
            id: 'code-1',
            type: 'breefer.codeEval',
            name: 'Compute Total',
            position: { x: 260, y: 120 },
            parameters: { code: 'return { total: (input.a || 0) + (input.b || 0) };' },
          },
        ],
        edges: [],
      },
    },
  ],
  async execute(context) {
    const code = typeof context.parameters['code'] === 'string' ? context.parameters['code'] : '';
    const timeoutMs = Number(context.parameters['timeoutMs'] ?? 500);

    const sandbox = Object.create(null) as Record<string, unknown>;
    sandbox['input'] = Object.freeze(structuredClone(context.input));

    let rawResult: unknown;
    try {
      const vmContext = vm.createContext(sandbox, {
        codeGeneration: { strings: false, wasm: false },
      });
      const script = new vm.Script(`(function(input) {\n${code}\n})(input)`);
      rawResult = script.runInContext(vmContext, { timeout: timeoutMs });
    } catch (err) {
      const errMsg =
        err instanceof Error
          ? err.message
          : err &&
              typeof err === 'object' &&
              'message' in err &&
              typeof (err as { message: unknown }).message === 'string'
            ? (err as { message: string }).message
            : 'runtime error';
      throw new BeaconError({
        code: 'CODE_EVAL_ERROR',
        category: 'validation',
        message: `Code node execution failed: ${errMsg}`,
        fixHint: 'Check your JavaScript syntax and ensure it finishes within timeoutMs.',
        cause: err,
      });
    }

    const serialized = JSON.stringify(rawResult);
    const parsed: unknown = serialized === undefined ? {} : JSON.parse(serialized);
    const data =
      parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : { result: parsed };

    context.reportProgress(100, 'Code executed');
    return { port: 'main', data };
  },
});

export default codeEvalNode;
