import { describe, expect, it } from 'vitest';
import { NodeRegistry, defineNode, validateNodeParameters } from '../index.js';

describe('@breefer/sdk', () => {
  it('enforces at least one example in defineNode', () => {
    expect(() =>
      defineNode({
        id: 'test.bad',
        name: 'Bad',
        version: '1.0.0',
        category: 'Utility',
        icon: 'box',
        description: 'Missing examples',
        inputs: [],
        outputs: [],
        parameters: [],
        credentials: [],
        examples: [],
        execute: async () => ({ port: 'main', data: {} }),
      }),
    ).toThrow(/at least one working example/);
  });

  it('validates parameter defaults, types, ranges, and JSON parsing', () => {
    const validated = validateNodeParameters(
      'test.node',
      [
        {
          name: 'retries',
          label: 'Retries',
          type: 'number',
          defaultValue: 2,
          validation: { min: 1, max: 5 },
        },
        { name: 'payload', label: 'Payload', type: 'json', required: true },
      ],
      { payload: '{"ok":true}' },
    );
    expect(validated['retries']).toBe(2);
    expect(validated['payload']).toEqual({ ok: true });
  });

  it('registers and resolves nodes via NodeRegistry', () => {
    const registry = new NodeRegistry();
    const node = defineNode({
      id: 'test.ok',
      name: 'OK',
      version: '1.0.0',
      category: 'Utility',
      icon: 'box',
      description: 'Valid node',
      inputs: [{ name: 'main', type: 'json' }],
      outputs: [{ name: 'main', type: 'json' }],
      parameters: [],
      credentials: [],
      examples: [{ name: 'Ex', workflow: { nodes: [], edges: [] } }],
      execute: async () => ({ port: 'main', data: { ok: true } }),
    });
    registry.register(node);
    expect(registry.get('test.ok').name).toBe('OK');
  });
});
