# Add a Node in 15 Minutes

This tutorial walks through creating a self-contained `json-pick` node in `packages/nodes/json-pick/` and registering it in `@breefer/server`.

## 1. Create the Node Directory

Create `packages/nodes/json-pick/package.json`:

```json
{
  "name": "@breefer/node-json-pick",
  "version": "0.1.0",
  "type": "module",
  "main": "./dist/index.js",
  "types": "./dist/index.d.ts",
  "scripts": {
    "build": "tsc -p tsconfig.json",
    "typecheck": "tsc -p tsconfig.json --noEmit",
    "test": "vitest run"
  },
  "dependencies": {
    "@breefer/core": "workspace:*",
    "@breefer/sdk": "workspace:*"
  },
  "devDependencies": {
    "typescript": "^5.8.2",
    "vitest": "^3.0.9"
  }
}
```

## 2. Implement the Node (`packages/nodes/json-pick/src/index.ts`)

```ts
import { BeaconError } from '@breefer/core';
import { defineNode, type NodeDefinition } from '@breefer/sdk';

export const jsonPickNode: NodeDefinition = defineNode({
  id: 'breefer.jsonPick',
  name: 'JSON Pick',
  version: '1.0.0',
  category: 'Data Transform',
  icon: 'filter',
  description: 'Extracts specified keys from an incoming JSON object.',
  inputs: [{ name: 'main', type: 'json' }],
  outputs: [{ name: 'main', type: 'json' }],
  parameters: [
    {
      name: 'keys',
      label: 'Keys (comma-separated)',
      type: 'string',
      required: true,
      ui: { placeholder: 'id,title,status' },
    },
  ],
  credentials: [],
  examples: [
    {
      name: 'Pick ID and Title',
      workflow: {
        nodes: [
          {
            id: 'pick-1',
            type: 'breefer.jsonPick',
            name: 'JSON Pick',
            position: { x: 240, y: 120 },
            parameters: { keys: 'id,title' },
          },
        ],
        edges: [],
      },
    },
  ],
  async execute(context) {
    const rawKeys = String(context.parameters['keys'] ?? '');
    const keys = rawKeys
      .split(',')
      .map((k) => k.trim())
      .filter(Boolean);
    if (keys.length === 0) {
      throw new BeaconError({
        code: 'EMPTY_KEY_LIST',
        category: 'validation',
        message: 'JSON Pick requires at least one key.',
        fixHint: 'Provide comma-separated field names such as "id,title".',
      });
    }
    const output: Record<string, unknown> = {};
    for (const key of keys) {
      if (key in context.input) {
        output[key] = context.input[key];
      }
    }
    return { port: 'main', data: output };
  },
});

export default jsonPickNode;
```

## 3. Add Tests (`src/__tests__/json-pick.test.ts`) and `README.md`

Every node must test success, failure, retryable vs non-retryable behavior, and parameter validation. Never import from another node package.

## 4. Register in `@breefer/server`

Add `@breefer/node-json-pick` to `packages/server/package.json` and register it in `packages/server/src/bootstrap.ts`:

```ts
nodeRegistry.register(jsonPickNode);
```

## 5. Verify & Regenerate Catalog

```bash
pnpm install
pnpm build
pnpm test
pnpm docs:catalog
```

The UI Inspector automatically generates its form from your `parameters` array — no frontend edits required.
