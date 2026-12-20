import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { BeaconError, interpolateTemplate } from '@breefer/core';
import { defineNode, type NodeDefinition } from '@breefer/sdk';

export interface DataStoreNodeOptions {
  baseDir?: string;
}

const UNSAFE_KEYS = new Set(['__proto__', 'prototype', 'constructor']);

function resolveRoot(options: DataStoreNodeOptions): string {
  const configured = options.baseDir ?? process.env['BREEFER_FILES_DIR'] ?? './data/files';
  return resolve(configured);
}

function validateNamespace(raw: string): string {
  const namespace = raw.trim();
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(namespace)) {
    throw new BeaconError({
      code: 'DATA_STORE_INVALID_NAMESPACE',
      category: 'validation',
      message: `Invalid data store namespace "${raw}".`,
      fixHint:
        'Use 1-64 letters, numbers, dots, underscores, or dashes, starting with a letter or number.',
    });
  }
  return namespace;
}

function hasControlCharacter(text: string): boolean {
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    if (code < 32 || code === 127) return true;
  }
  return false;
}

function validateKey(raw: string): string {
  const key = raw.trim();
  if (!key || key.length > 200 || hasControlCharacter(key) || UNSAFE_KEYS.has(key)) {
    throw new BeaconError({
      code: 'DATA_STORE_INVALID_KEY',
      category: 'validation',
      message: 'Data store keys must be 1-200 printable characters and not reserved object names.',
      fixHint: 'Use a key such as "lastRun" or "{{input.id}}".',
    });
  }
  return key;
}

function readStore(filePath: string, namespace: string): Record<string, unknown> {
  if (!existsSync(filePath)) return {};
  const text = readFileSync(filePath, 'utf8').trim();
  if (!text) return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(text) as unknown;
  } catch (err) {
    throw new BeaconError({
      code: 'DATA_STORE_CORRUPT',
      category: 'validation',
      message: `Data store namespace "${namespace}" contains invalid JSON.`,
      fixHint: 'Repair or remove the corrupted file under BREEFER_FILES_DIR/kv and rerun.',
      cause: err,
    });
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new BeaconError({
      code: 'DATA_STORE_CORRUPT',
      category: 'validation',
      message: `Data store namespace "${namespace}" must contain a JSON object.`,
      fixHint: 'Repair or remove the corrupted file under BREEFER_FILES_DIR/kv and rerun.',
    });
  }
  return parsed as Record<string, unknown>;
}

function writeStore(filePath: string, store: Record<string, unknown>): void {
  mkdirSync(dirname(filePath), { recursive: true });
  const tempPath = `${filePath}.${process.pid}.${randomUUID()}.tmp`;
  writeFileSync(tempPath, `${JSON.stringify(store, null, 2)}\n`, 'utf8');
  try {
    renameSync(tempPath, filePath);
  } catch (err) {
    rmSync(tempPath, { force: true });
    throw err;
  }
}

function transformValue(value: unknown, scope: Record<string, unknown>): unknown {
  if (typeof value === 'string') return interpolateTemplate(value, scope);
  if (Array.isArray(value)) return value.map((item) => transformValue(item, scope));
  if (value && typeof value === 'object') {
    const output: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      output[key] = transformValue(entry, scope);
    }
    return output;
  }
  return value;
}

function parseRawValue(raw: unknown): unknown {
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw) as unknown;
    } catch {
      return raw;
    }
  }
  return raw;
}

export function createDataStoreNode(options: DataStoreNodeOptions = {}): NodeDefinition {
  return defineNode({
    id: 'breefer.dataStore',
    name: 'Data Store (JSON)',
    version: '1.0.0',
    category: 'Database',
    icon: 'database',
    description:
      'Reads, writes, deletes, and lists JSON keys in a sandboxed per-namespace file store for workflow state and deduplication.',
    inputs: [{ name: 'main', type: 'json' }],
    outputs: [
      {
        name: 'main',
        type: 'json',
        description: 'Input with the stored value, found/deleted flags, or key list.',
      },
    ],
    parameters: [
      {
        name: 'operation',
        label: 'Operation',
        type: 'select',
        required: true,
        defaultValue: 'get',
        options: [
          { label: 'Get value by key', value: 'get' },
          { label: 'Set value by key', value: 'set' },
          { label: 'Delete key', value: 'delete' },
          { label: 'List keys', value: 'list' },
        ],
      },
      {
        name: 'namespace',
        label: 'Namespace',
        type: 'string',
        required: true,
        defaultValue: 'workflow-state',
        validation: { pattern: '^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$' },
        ui: {
          placeholder: 'workflow-state',
          helpText:
            'Stored as BREEFER_FILES_DIR/kv/<namespace>.json. Letters, numbers, dots, dashes, underscores only.',
        },
      },
      {
        name: 'key',
        label: 'Key (templates supported)',
        type: 'string',
        required: false,
        defaultValue: 'lastRun',
        ui: {
          supportsTemplates: true,
          helpText: 'Required for get, set, and delete. Ignored for list.',
        },
      },
      {
        name: 'value',
        label: 'Value To Store (JSON)',
        type: 'json',
        required: false,
        defaultValue: { lastRun: '{{input.timestamp}}' },
        ui: {
          rows: 5,
          supportsTemplates: true,
          helpText: 'Set operation only. String values support {{input.field}} templates.',
        },
      },
    ],
    credentials: [],
    examples: [
      {
        name: 'Remember Last Run Timestamp',
        workflow: {
          nodes: [
            {
              id: 'store-set-1',
              type: 'breefer.dataStore',
              name: 'Save Last Run',
              position: { x: 260, y: 120 },
              parameters: {
                operation: 'set',
                namespace: 'daily-digest',
                key: 'lastRun',
                value: { timestamp: '{{input.timestamp}}' },
              },
            },
          ],
          edges: [],
        },
      },
    ],
    async execute(context) {
      const operationRaw =
        typeof context.parameters['operation'] === 'string'
          ? context.parameters['operation']
          : 'get';
      const operation = ['get', 'set', 'delete', 'list'].includes(operationRaw)
        ? operationRaw
        : 'get';
      const namespaceRaw =
        typeof context.parameters['namespace'] === 'string'
          ? context.parameters['namespace']
          : 'workflow-state';
      const namespace = validateNamespace(namespaceRaw);
      const filePath = resolve(resolveRoot(options), 'kv', `${namespace}.json`);
      const store = readStore(filePath, namespace);

      if (operation === 'list') {
        const keys = Object.keys(store).sort();
        context.reportProgress(100, `Listed ${keys.length} keys in ${namespace}`);
        return {
          port: 'main',
          data: {
            ...context.input,
            operation,
            namespace,
            keys,
            count: keys.length,
          },
        };
      }

      const keyTemplate =
        typeof context.parameters['key'] === 'string' ? context.parameters['key'] : '';
      const renderedKey = interpolateTemplate(keyTemplate, { input: context.input });
      const key = validateKey(renderedKey);

      if (operation === 'get') {
        const found = Object.prototype.hasOwnProperty.call(store, key);
        context.reportProgress(100, found ? `Found key ${key}` : `Key ${key} not found`);
        return {
          port: 'main',
          data: {
            ...context.input,
            operation,
            namespace,
            key,
            found,
            value: found ? store[key] : null,
          },
        };
      }

      if (operation === 'delete') {
        const found = Object.prototype.hasOwnProperty.call(store, key);
        if (found) {
          delete store[key];
          writeStore(filePath, store);
        }
        context.reportProgress(100, found ? `Deleted key ${key}` : `Key ${key} was already absent`);
        return {
          port: 'main',
          data: {
            ...context.input,
            operation,
            namespace,
            key,
            deleted: found,
            found: false,
            value: null,
            keyCount: Object.keys(store).length,
          },
        };
      }

      const rawValue = parseRawValue(context.parameters['value']);
      const value =
        rawValue === undefined ? null : transformValue(rawValue, { input: context.input });
      store[key] = value;
      writeStore(filePath, store);
      context.reportProgress(100, `Stored key ${key} in ${namespace}`);
      return {
        port: 'main',
        data: {
          ...context.input,
          operation,
          namespace,
          key,
          stored: true,
          found: true,
          value,
          keyCount: Object.keys(store).length,
        },
      };
    },
  });
}

export const dataStoreNode = createDataStoreNode();

export default dataStoreNode;
