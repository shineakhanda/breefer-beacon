import { BeaconError, interpolateTemplate } from '@breefer/core';
import { defineNode, type NodeDefinition } from '@breefer/sdk';

function transformValue(val: unknown, scope: Record<string, unknown>): unknown {
  if (typeof val === 'string') {
    return interpolateTemplate(val, scope);
  }
  if (Array.isArray(val)) {
    return val.map((item) => transformValue(item, scope));
  }
  if (val && typeof val === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      out[k] = transformValue(v, scope);
    }
    return out;
  }
  return val;
}

function resolvePath(data: unknown, path: string): unknown {
  if (!path.trim()) return data;
  let current: unknown = data;
  for (const part of path
    .split('.')
    .map((p) => p.trim())
    .filter(Boolean)) {
    if (current === null || typeof current !== 'object') return undefined;
    current = (current as Record<string, unknown>)[part];
  }
  return current;
}

export const parseJsonNode: NodeDefinition = defineNode({
  id: 'breefer.parseJson',
  name: 'Parse JSON',
  version: '1.0.0',
  category: 'Data Transform',
  icon: 'braces',
  description:
    'Parses a JSON string from an input field, optionally unwrapping Markdown code fences and handling errors gracefully.',
  inputs: [{ name: 'main', type: 'json' }],
  outputs: [
    { name: 'main', type: 'json', description: 'Input with the parsed value and parse status.' },
  ],
  parameters: [
    {
      name: 'inputField',
      label: 'Input Field',
      type: 'string',
      required: true,
      defaultValue: 'text',
      ui: {
        helpText:
          'Dotted path to the JSON text, e.g. "text", "body", or "choices.0.message.content".',
      },
    },
    {
      name: 'outputField',
      label: 'Output Field',
      type: 'string',
      required: false,
      defaultValue: 'parsed',
    },
    {
      name: 'stripCodeFences',
      label: 'Strip Markdown Code Fences',
      type: 'boolean',
      required: false,
      defaultValue: true,
      ui: { helpText: 'Unwraps ```json ... ``` responses before parsing.' },
    },
    {
      name: 'strict',
      label: 'Fail On Invalid JSON',
      type: 'boolean',
      required: false,
      defaultValue: false,
      ui: {
        helpText:
          'When off, invalid JSON returns valid=false and parseError so a downstream branch can handle it.',
      },
    },
  ],
  credentials: [],
  examples: [
    {
      name: 'Parse LLM JSON Response',
      workflow: {
        nodes: [
          {
            id: 'parse-json-1',
            type: 'breefer.parseJson',
            name: 'Parse Model Output',
            position: { x: 260, y: 120 },
            parameters: { inputField: 'text', outputField: 'parsed', stripCodeFences: true },
          },
        ],
        edges: [],
      },
    },
  ],
  async execute(context) {
    const inputField =
      typeof context.parameters['inputField'] === 'string' &&
      context.parameters['inputField'].trim()
        ? context.parameters['inputField'].trim()
        : 'text';
    const outputField =
      typeof context.parameters['outputField'] === 'string' &&
      context.parameters['outputField'].trim()
        ? context.parameters['outputField'].trim()
        : 'parsed';
    const stripCodeFences = context.parameters['stripCodeFences'] !== false;
    const strict = context.parameters['strict'] === true;

    const rawValue = resolvePath(context.input, inputField);
    let parsedValue: unknown = rawValue;
    let valid = true;
    let parseError: string | null = null;

    if (typeof rawValue === 'string') {
      let text = rawValue.trim();
      if (stripCodeFences) {
        const fenced = text.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
        if (fenced) text = fenced[1]!.trim();
      }
      if (!text) {
        valid = false;
        parseError = 'Input JSON string is empty.';
        parsedValue = null;
      } else {
        try {
          parsedValue = JSON.parse(text) as unknown;
        } catch (err) {
          valid = false;
          parseError = err instanceof Error ? err.message : 'Invalid JSON text.';
          parsedValue = null;
        }
      }
    } else if (rawValue === undefined || rawValue === null) {
      valid = false;
      parseError = `Input field "${inputField}" was not found.`;
      parsedValue = null;
    }

    if (!valid && strict) {
      throw new BeaconError({
        code: 'INVALID_JSON_TEXT',
        category: 'validation',
        message: `Could not parse JSON from "${inputField}": ${parseError ?? 'invalid JSON'}.`,
        fixHint:
          'Check the upstream text, enable Strip Markdown Code Fences for LLM output, or turn off Fail On Invalid JSON.',
        details: { inputField },
      });
    }

    context.reportProgress(100, valid ? 'JSON parsed' : 'JSON parse failed');
    return {
      port: 'main',
      data: {
        ...context.input,
        [outputField]: parsedValue,
        valid,
        parseError,
      },
    };
  },
});

export const jsonTransformNode: NodeDefinition = defineNode({
  id: 'breefer.jsonTransform',
  name: 'JSON Transform',
  version: '1.0.0',
  category: 'Data Transform',
  icon: 'braces',
  description: 'Builds a reshaped JSON object using {{input.*}} template mappings.',
  inputs: [{ name: 'main', type: 'json' }],
  outputs: [{ name: 'main', type: 'json' }],
  parameters: [
    {
      name: 'template',
      label: 'Output JSON Template',
      type: 'json',
      required: true,
      defaultValue: {
        summary: '{{input.text}}',
        sourceCorrelation: '{{input.correlationId}}',
      },
      ui: {
        rows: 5,
        supportsTemplates: true,
        helpText: 'Use {{input.field}} inside string values to map upstream fields.',
      },
    },
  ],
  credentials: [],
  examples: [
    {
      name: 'Reshape API Response',
      workflow: {
        nodes: [
          {
            id: 'tx-1',
            type: 'breefer.jsonTransform',
            name: 'Map Output',
            position: { x: 260, y: 120 },
            parameters: { template: { title: '{{input.name}}', id: '{{input.id}}' } },
          },
        ],
        edges: [],
      },
    },
  ],
  async execute(context) {
    const rawTemplate = context.parameters['template'];
    const result = transformValue(rawTemplate, { input: context.input });
    const data =
      result && typeof result === 'object' && !Array.isArray(result)
        ? (result as Record<string, unknown>)
        : { value: result };
    context.reportProgress(100, 'JSON transformed');
    return { port: 'main', data };
  },
});

export default jsonTransformNode;
