# `@breefer/sdk`

Stable, semver-versioned public extension API for Breefer Beacon nodes, LLM providers, triggers, and credential types.

## Usage

```ts
import { defineNode } from '@breefer/sdk';

export const myNode = defineNode({
  id: 'example.echo',
  name: 'Echo',
  version: '1.0.0',
  category: 'Utility',
  icon: 'terminal',
  description: 'Passes input data through unchanged.',
  inputs: [{ name: 'main', type: 'json' }],
  outputs: [{ name: 'main', type: 'json' }],
  parameters: [],
  credentials: [],
  examples: [{ name: 'Basic echo', workflow: { nodes: [], edges: [] } }],
  async execute(ctx) {
    return { port: 'main', data: ctx.input };
  },
});
```
