import { BeaconError, interpolateTemplate } from '@breefer/core';
import { defineNode, type NodeDefinition } from '@breefer/sdk';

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

function requireArray(value: unknown, label: string): unknown[] {
  if (!Array.isArray(value)) {
    throw new BeaconError({
      code: 'ITEMS_FIELD_NOT_ARRAY',
      category: 'validation',
      message: `Input field "${label}" must be an array.`,
      fixHint: `Pass an array in "${label}" or point the node at the field containing your list.`,
    });
  }
  return value;
}

function transformValue(value: unknown, scope: Record<string, unknown>): unknown {
  if (typeof value === 'string') return interpolateTemplate(value, scope);
  if (Array.isArray(value)) return value.map((item) => transformValue(item, scope));
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      out[key] = transformValue(entry, scope);
    }
    return out;
  }
  return value;
}

function parseJsonArray(value: unknown, label: string): unknown[] {
  if (typeof value === 'string') {
    try {
      const parsed: unknown = JSON.parse(value);
      if (!Array.isArray(parsed)) throw new Error('not an array');
      return parsed;
    } catch {
      throw new BeaconError({
        code: 'INVALID_ARRAY_JSON',
        category: 'validation',
        message: `${label} must be valid JSON array text.`,
        fixHint: `Provide a JSON array such as [{"field":"name","operator":"equals","value":"Ada"}].`,
      });
    }
  }
  if (Array.isArray(value)) return value;
  throw new BeaconError({
    code: 'INVALID_ARRAY_JSON',
    category: 'validation',
    message: `${label} must be an array.`,
    fixHint: `Provide a JSON array for ${label}.`,
  });
}

function stringifyValue(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint') {
    return String(value);
  }
  if (value instanceof Date) return value.toISOString();
  try {
    return JSON.stringify(value) ?? '';
  } catch {
    return '';
  }
}

function compare(actual: unknown, operator: string, expected: unknown): boolean {
  const textActual = stringifyValue(actual);
  const textExpected = stringifyValue(expected);
  switch (operator) {
    case 'equals':
      return textActual === textExpected;
    case 'not_equals':
      return textActual !== textExpected;
    case 'contains':
      return Array.isArray(actual)
        ? actual.some((item) => stringifyValue(item) === textExpected)
        : textActual.toLowerCase().includes(textExpected.toLowerCase());
    case 'starts_with':
      return textActual.startsWith(textExpected);
    case 'ends_with':
      return textActual.endsWith(textExpected);
    case 'gt':
      return Number(actual) > Number(expected);
    case 'gte':
      return Number(actual) >= Number(expected);
    case 'lt':
      return Number(actual) < Number(expected);
    case 'lte':
      return Number(actual) <= Number(expected);
    case 'exists':
      return actual !== undefined && actual !== null && textActual.trim().length > 0;
    case 'not_exists':
      return actual === undefined || actual === null || textActual.trim().length === 0;
    case 'regex': {
      try {
        return new RegExp(textExpected).test(textActual);
      } catch {
        return false;
      }
    }
    case 'in': {
      const allowed = Array.isArray(expected)
        ? expected
        : textExpected
            .split(',')
            .map((part) => part.trim())
            .filter(Boolean);
      return allowed.some((item) => stringifyValue(item) === textActual);
    }
    default:
      return false;
  }
}

export const editFieldsNode: NodeDefinition = defineNode({
  id: 'breefer.editFields',
  name: 'Edit Fields (Set)',
  version: '1.0.0',
  category: 'Data Transform',
  icon: 'edit',
  description:
    'Creates or overwrites fields with template-aware values and optionally keeps existing fields.',
  inputs: [{ name: 'main', type: 'json' }],
  outputs: [
    { name: 'main', type: 'json', description: 'Original input merged with edited fields.' },
  ],
  parameters: [
    {
      name: 'fields',
      label: 'Fields to Set (JSON)',
      type: 'json',
      required: true,
      defaultValue: { message: 'Hello {{input.name}}', processed: true },
      ui: {
        rows: 5,
        supportsTemplates: true,
        helpText:
          'String values support {{input.field}} templates. Nested objects and arrays work too.',
      },
    },
    {
      name: 'keepInput',
      label: 'Include Input Fields',
      type: 'boolean',
      required: false,
      defaultValue: true,
      ui: {
        helpText:
          'When enabled, upstream fields are preserved and edited fields are merged on top.',
      },
    },
    {
      name: 'removeFields',
      label: 'Remove Fields (comma-separated)',
      type: 'string',
      required: false,
      defaultValue: '',
      ui: { placeholder: 'debug, temporaryId' },
    },
  ],
  credentials: [],
  examples: [
    {
      name: 'Compose Message Fields',
      workflow: {
        nodes: [
          {
            id: 'set-1',
            type: 'breefer.editFields',
            name: 'Edit Fields',
            position: { x: 260, y: 120 },
            parameters: { fields: { greeting: 'Hello {{input.name}}' }, keepInput: true },
          },
        ],
        edges: [],
      },
    },
  ],
  async execute(context) {
    const rawFields = context.parameters['fields'];
    const fields =
      rawFields && typeof rawFields === 'object' && !Array.isArray(rawFields)
        ? (rawFields as Record<string, unknown>)
        : {};
    const keepInput = context.parameters['keepInput'] !== false;
    const transformed = transformValue(fields, { input: context.input }) as Record<string, unknown>;
    const result: Record<string, unknown> = keepInput
      ? { ...context.input, ...transformed }
      : { ...transformed };
    const removeRaw =
      typeof context.parameters['removeFields'] === 'string'
        ? context.parameters['removeFields']
        : '';
    for (const field of removeRaw
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean)) {
      delete result[field];
    }
    context.reportProgress(100, 'Fields updated');
    return { port: 'main', data: result };
  },
});

export const filterItemsNode: NodeDefinition = defineNode({
  id: 'breefer.filterItems',
  name: 'Filter Items',
  version: '1.0.0',
  category: 'Data Transform',
  icon: 'filter',
  description: 'Filters an array of items using one or more field conditions (all or any).',
  inputs: [{ name: 'main', type: 'json' }],
  outputs: [
    { name: 'main', type: 'json', description: 'Input with the filtered array and counts.' },
  ],
  parameters: [
    {
      name: 'itemsField',
      label: 'Items Field',
      type: 'string',
      required: true,
      defaultValue: 'items',
      ui: { helpText: 'Dotted path of the array to filter, e.g. "items" or "data.results".' },
    },
    {
      name: 'conditions',
      label: 'Conditions (JSON array)',
      type: 'json',
      required: true,
      defaultValue: [{ field: 'score', operator: 'gte', value: 80 }],
      ui: {
        rows: 5,
        helpText:
          'Each condition has field, operator, value. Operators: equals, not_equals, contains, starts_with, ends_with, gt, gte, lt, lte, exists, not_exists, regex, in.',
      },
    },
    {
      name: 'matchMode',
      label: 'Match Mode',
      type: 'select',
      required: false,
      defaultValue: 'all',
      options: [
        { label: 'All conditions (AND)', value: 'all' },
        { label: 'Any condition (OR)', value: 'any' },
      ],
    },
  ],
  credentials: [],
  examples: [
    {
      name: 'Keep Passing Scores',
      workflow: {
        nodes: [
          {
            id: 'filter-1',
            type: 'breefer.filterItems',
            name: 'Filter Passing',
            position: { x: 260, y: 120 },
            parameters: {
              itemsField: 'items',
              conditions: [{ field: 'score', operator: 'gte', value: 80 }],
              matchMode: 'all',
            },
          },
        ],
        edges: [],
      },
    },
  ],
  async execute(context) {
    const itemsField =
      typeof context.parameters['itemsField'] === 'string' &&
      context.parameters['itemsField'].trim()
        ? context.parameters['itemsField'].trim()
        : 'items';
    const items = requireArray(resolvePath(context.input, itemsField), itemsField);
    const rawConditions = parseJsonArray(context.parameters['conditions'], 'Conditions');
    const conditions = rawConditions
      .filter(
        (entry): entry is Record<string, unknown> => Boolean(entry) && typeof entry === 'object',
      )
      .map((entry) => ({
        field: typeof entry['field'] === 'string' ? entry['field'] : '',
        operator: typeof entry['operator'] === 'string' ? entry['operator'] : 'equals',
        value: entry['value'],
      }));
    const mode = context.parameters['matchMode'] === 'any' ? 'any' : 'all';
    const filtered = items.filter((item) => {
      if (conditions.length === 0) return true;
      const results = conditions.map((condition) =>
        compare(resolvePath(item, condition.field), condition.operator, condition.value),
      );
      return mode === 'any' ? results.some(Boolean) : results.every(Boolean);
    });

    context.reportProgress(100, `Filtered ${items.length} → ${filtered.length} items`);
    return {
      port: 'main',
      data: {
        ...context.input,
        [itemsField]: filtered,
        itemCount: filtered.length,
        removedCount: items.length - filtered.length,
      },
    };
  },
});

export const sortItemsNode: NodeDefinition = defineNode({
  id: 'breefer.sortItems',
  name: 'Sort Items',
  version: '1.0.0',
  category: 'Data Transform',
  icon: 'sort',
  description: 'Sorts an array of items by a field or whole-value string with optional limit.',
  inputs: [{ name: 'main', type: 'json' }],
  outputs: [{ name: 'main', type: 'json', description: 'Input with the sorted array.' }],
  parameters: [
    {
      name: 'itemsField',
      label: 'Items Field',
      type: 'string',
      required: true,
      defaultValue: 'items',
    },
    {
      name: 'field',
      label: 'Sort Field',
      type: 'string',
      required: false,
      defaultValue: 'score',
      ui: { helpText: 'Leave blank to sort by JSON-stringified item value.' },
    },
    {
      name: 'direction',
      label: 'Direction',
      type: 'select',
      required: true,
      defaultValue: 'desc',
      options: [
        { label: 'Descending (high → low)', value: 'desc' },
        { label: 'Ascending (low → high)', value: 'asc' },
      ],
    },
    {
      name: 'valueType',
      label: 'Compare As',
      type: 'select',
      required: false,
      defaultValue: 'auto',
      options: [
        { label: 'Auto (numbers when both numeric)', value: 'auto' },
        { label: 'Number', value: 'number' },
        { label: 'Text', value: 'string' },
      ],
    },
    {
      name: 'limit',
      label: 'Keep Top N (0 = all)',
      type: 'number',
      required: false,
      defaultValue: 0,
      validation: { min: 0, max: 10000 },
    },
  ],
  credentials: [],
  examples: [
    {
      name: 'Top Scores First',
      workflow: {
        nodes: [
          {
            id: 'sort-1',
            type: 'breefer.sortItems',
            name: 'Sort By Score',
            position: { x: 260, y: 120 },
            parameters: { itemsField: 'items', field: 'score', direction: 'desc', limit: 5 },
          },
        ],
        edges: [],
      },
    },
  ],
  async execute(context) {
    const itemsField =
      typeof context.parameters['itemsField'] === 'string' &&
      context.parameters['itemsField'].trim()
        ? context.parameters['itemsField'].trim()
        : 'items';
    const items = [...requireArray(resolvePath(context.input, itemsField), itemsField)];
    const field =
      typeof context.parameters['field'] === 'string' ? context.parameters['field'] : '';
    const direction = context.parameters['direction'] === 'asc' ? 1 : -1;
    const valueType =
      typeof context.parameters['valueType'] === 'string'
        ? context.parameters['valueType']
        : 'auto';
    const limitRaw = Number(context.parameters['limit'] ?? 0);
    const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? Math.trunc(limitRaw) : 0;

    const valueOf = (item: unknown): unknown => (field ? resolvePath(item, field) : item);
    items.sort((left, right) => {
      const a = valueOf(left);
      const b = valueOf(right);
      if (a === b) return 0;
      if (a === undefined || a === null) return 1;
      if (b === undefined || b === null) return -1;
      const numA = Number(a);
      const numB = Number(b);
      if (
        (valueType === 'number' ||
          (valueType === 'auto' && Number.isFinite(numA) && Number.isFinite(numB))) &&
        Number.isFinite(numA) &&
        Number.isFinite(numB)
      ) {
        return (numA - numB) * direction;
      }
      return stringifyValue(a).localeCompare(stringifyValue(b)) * direction;
    });
    const sorted = limit > 0 ? items.slice(0, limit) : items;
    context.reportProgress(100, `Sorted ${sorted.length} items`);
    return {
      port: 'main',
      data: { ...context.input, [itemsField]: sorted, itemCount: sorted.length },
    };
  },
});

interface AggregateSpec {
  operation: string;
  field: string;
  alias: string;
}

export const aggregateItemsNode: NodeDefinition = defineNode({
  id: 'breefer.aggregateItems',
  name: 'Aggregate Items',
  version: '1.0.0',
  category: 'Data Transform',
  icon: 'sigma',
  description:
    'Groups items and computes count, sum, average, min, max, distinct count, first, last, or collected values.',
  inputs: [{ name: 'main', type: 'json' }],
  outputs: [{ name: 'main', type: 'json', description: 'Input with grouped aggregation results.' }],
  parameters: [
    {
      name: 'itemsField',
      label: 'Items Field',
      type: 'string',
      required: true,
      defaultValue: 'items',
    },
    {
      name: 'groupBy',
      label: 'Group By Field',
      type: 'string',
      required: false,
      defaultValue: 'team',
      ui: { helpText: 'Leave blank to aggregate the entire array into one result row.' },
    },
    {
      name: 'aggregations',
      label: 'Aggregations (JSON array)',
      type: 'json',
      required: true,
      defaultValue: [
        { operation: 'count', alias: 'count' },
        { operation: 'sum', field: 'score', alias: 'totalScore' },
        { operation: 'avg', field: 'score', alias: 'avgScore' },
      ],
      ui: {
        rows: 5,
        helpText:
          'Each entry: operation (count, sum, avg, min, max, distinct_count, first, last, collect), field, alias.',
      },
    },
    {
      name: 'outputField',
      label: 'Output Field',
      type: 'string',
      required: false,
      defaultValue: 'groups',
    },
  ],
  credentials: [],
  examples: [
    {
      name: 'Team Totals',
      workflow: {
        nodes: [
          {
            id: 'agg-1',
            type: 'breefer.aggregateItems',
            name: 'Aggregate Teams',
            position: { x: 260, y: 120 },
            parameters: {
              itemsField: 'items',
              groupBy: 'team',
              aggregations: [
                { operation: 'count', alias: 'count' },
                { operation: 'sum', field: 'score', alias: 'totalScore' },
              ],
            },
          },
        ],
        edges: [],
      },
    },
  ],
  async execute(context) {
    const itemsField =
      typeof context.parameters['itemsField'] === 'string' &&
      context.parameters['itemsField'].trim()
        ? context.parameters['itemsField'].trim()
        : 'items';
    const items = requireArray(resolvePath(context.input, itemsField), itemsField);
    const groupBy =
      typeof context.parameters['groupBy'] === 'string' ? context.parameters['groupBy'].trim() : '';
    const outputField =
      typeof context.parameters['outputField'] === 'string' &&
      context.parameters['outputField'].trim()
        ? context.parameters['outputField'].trim()
        : 'groups';
    const specs = parseJsonArray(context.parameters['aggregations'], 'Aggregations').map(
      (entry): AggregateSpec => {
        const record = entry && typeof entry === 'object' ? (entry as Record<string, unknown>) : {};
        const operation = typeof record['operation'] === 'string' ? record['operation'] : 'count';
        const field = typeof record['field'] === 'string' ? record['field'] : '';
        const alias =
          typeof record['alias'] === 'string' && record['alias'].trim()
            ? record['alias'].trim()
            : `${operation}${field ? `_${field}` : ''}`;
        return { operation, field, alias };
      },
    );

    const grouped = new Map<string, { key: unknown; items: unknown[] }>();
    if (groupBy) {
      for (const item of items) {
        const keyValue = resolvePath(item, groupBy);
        const key =
          keyValue === undefined || keyValue === null ? '__null__' : JSON.stringify(keyValue);
        const group = grouped.get(key) ?? { key: keyValue ?? null, items: [] };
        group.items.push(item);
        grouped.set(key, group);
      }
    } else {
      grouped.set('__all__', { key: null, items });
    }

    const groups = Array.from(grouped.values()).map((group) => {
      const row: Record<string, unknown> = { key: group.key, count: group.items.length };
      for (const spec of specs) {
        const values = spec.field
          ? group.items
              .map((item) => resolvePath(item, spec.field))
              .filter((value) => value !== undefined && value !== null)
          : group.items;
        if (spec.operation === 'count') {
          row[spec.alias] = spec.field ? values.length : group.items.length;
          continue;
        }
        if (spec.operation === 'sum' || spec.operation === 'avg') {
          const nums = values
            .map((value) => Number(value))
            .filter((value) => Number.isFinite(value));
          const total = nums.reduce((sum, value) => sum + value, 0);
          row[spec.alias] =
            spec.operation === 'sum'
              ? total
              : nums.length > 0
                ? Number((total / nums.length).toFixed(6))
                : 0;
          continue;
        }
        if (spec.operation === 'min' || spec.operation === 'max') {
          const nums = values
            .map((value) => Number(value))
            .filter((value) => Number.isFinite(value));
          row[spec.alias] =
            nums.length === 0
              ? null
              : spec.operation === 'min'
                ? Math.min(...nums)
                : Math.max(...nums);
          continue;
        }
        if (spec.operation === 'distinct_count') {
          row[spec.alias] = new Set(values.map((value) => JSON.stringify(value))).size;
          continue;
        }
        if (spec.operation === 'first') {
          row[spec.alias] = values[0] ?? null;
          continue;
        }
        if (spec.operation === 'last') {
          row[spec.alias] = values.length > 0 ? values[values.length - 1] : null;
          continue;
        }
        if (spec.operation === 'collect') {
          row[spec.alias] = values.slice(0, 1000);
          continue;
        }
        row[spec.alias] = null;
      }
      return row;
    });

    context.reportProgress(100, `Aggregated ${items.length} items into ${groups.length} groups`);
    return {
      port: 'main',
      data: { ...context.input, [outputField]: groups, groupCount: groups.length },
    };
  },
});

export const splitOutNode: NodeDefinition = defineNode({
  id: 'breefer.splitOut',
  name: 'Split Out',
  version: '1.0.0',
  category: 'Data Transform',
  icon: 'split',
  description:
    'Copies an array from any nested input field into a standard target items array for downstream nodes.',
  inputs: [{ name: 'main', type: 'json' }],
  outputs: [
    { name: 'main', type: 'json', description: 'Input with the extracted array and count.' },
  ],
  parameters: [
    {
      name: 'sourceField',
      label: 'Source Array Field',
      type: 'string',
      required: true,
      defaultValue: 'data.results',
      ui: { helpText: 'Dotted path to the array in the incoming JSON.' },
    },
    {
      name: 'targetField',
      label: 'Target Field',
      type: 'string',
      required: true,
      defaultValue: 'items',
    },
  ],
  credentials: [],
  examples: [
    {
      name: 'Normalize API Results',
      workflow: {
        nodes: [
          {
            id: 'split-1',
            type: 'breefer.splitOut',
            name: 'Split Results To Items',
            position: { x: 260, y: 120 },
            parameters: { sourceField: 'data.results', targetField: 'items' },
          },
        ],
        edges: [],
      },
    },
  ],
  async execute(context) {
    const sourceField =
      typeof context.parameters['sourceField'] === 'string' &&
      context.parameters['sourceField'].trim()
        ? context.parameters['sourceField'].trim()
        : 'items';
    const targetField =
      typeof context.parameters['targetField'] === 'string' &&
      context.parameters['targetField'].trim()
        ? context.parameters['targetField'].trim()
        : 'items';
    const value = resolvePath(context.input, sourceField);
    const items = Array.isArray(value)
      ? value
      : value === undefined || value === null
        ? []
        : [value];
    context.reportProgress(100, `Extracted ${items.length} items from ${sourceField}`);
    return {
      port: 'main',
      data: { ...context.input, [targetField]: items, itemCount: items.length },
    };
  },
});

function normalizeKeyValue(value: unknown, caseSensitive: boolean): unknown {
  if (typeof value === 'string') return caseSensitive ? value : value.toLowerCase();
  if (Array.isArray(value)) return value.map((entry) => normalizeKeyValue(entry, caseSensitive));
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const normalized: Record<string, unknown> = {};
    for (const key of Object.keys(record).sort()) {
      normalized[key] = normalizeKeyValue(record[key], caseSensitive);
    }
    return normalized;
  }
  return value;
}

function toKeyString(value: unknown): string {
  if (value === undefined) return 'undefined';
  if (typeof value === 'bigint') return value.toString();
  try {
    return JSON.stringify(value) ?? 'undefined';
  } catch {
    return '[unserializable]';
  }
}

export const dedupeItemsNode: NodeDefinition = defineNode({
  id: 'breefer.dedupeItems',
  name: 'Dedupe Items',
  version: '1.0.0',
  category: 'Data Transform',
  icon: 'layers',
  description:
    'Removes duplicate items from an array by selected key fields or by whole-item comparison.',
  inputs: [{ name: 'main', type: 'json' }],
  outputs: [
    { name: 'main', type: 'json', description: 'Input with the deduplicated array and counts.' },
  ],
  parameters: [
    {
      name: 'itemsField',
      label: 'Items Field',
      type: 'string',
      required: true,
      defaultValue: 'items',
      ui: { helpText: 'Dotted path of the array to deduplicate, e.g. "items" or "leads".' },
    },
    {
      name: 'keyFields',
      label: 'Key Fields (comma-separated)',
      type: 'string',
      required: false,
      defaultValue: 'email',
      ui: {
        placeholder: 'email, id',
        helpText:
          'Dotted field paths used to identify duplicates. Leave blank to compare whole items.',
      },
    },
    {
      name: 'caseSensitive',
      label: 'Case-Sensitive Comparison',
      type: 'boolean',
      required: false,
      defaultValue: true,
      ui: { helpText: 'When off, string keys are compared case-insensitively.' },
    },
    {
      name: 'keep',
      label: 'Which Duplicate To Keep',
      type: 'select',
      required: false,
      defaultValue: 'first',
      options: [
        { label: 'First occurrence', value: 'first' },
        { label: 'Last occurrence', value: 'last' },
      ],
    },
  ],
  credentials: [],
  examples: [
    {
      name: 'Deduplicate Leads By Email',
      workflow: {
        nodes: [
          {
            id: 'dedupe-1',
            type: 'breefer.dedupeItems',
            name: 'Dedupe Leads',
            position: { x: 260, y: 120 },
            parameters: {
              itemsField: 'leads',
              keyFields: 'email',
              caseSensitive: false,
              keep: 'last',
            },
          },
        ],
        edges: [],
      },
    },
  ],
  async execute(context) {
    const itemsField =
      typeof context.parameters['itemsField'] === 'string' &&
      context.parameters['itemsField'].trim()
        ? context.parameters['itemsField'].trim()
        : 'items';
    const items = requireArray(resolvePath(context.input, itemsField), itemsField);
    const keyFieldsRaw = context.parameters['keyFields'];
    const keyFields =
      typeof keyFieldsRaw === 'string'
        ? keyFieldsRaw
            .split(',')
            .map((field) => field.trim())
            .filter(Boolean)
        : [];
    const caseSensitive = context.parameters['caseSensitive'] !== false;
    const keepLast = context.parameters['keep'] === 'last';

    const seen = new Map<string, number>();
    const unique: unknown[] = [];
    const duplicateKeys = new Set<string>();
    for (const item of items) {
      const rawKey = keyFields.length
        ? keyFields.length === 1
          ? resolvePath(item, keyFields[0]!)
          : keyFields.map((field) => resolvePath(item, field))
        : item;
      const key = toKeyString(normalizeKeyValue(rawKey, caseSensitive));
      const existingIndex = seen.get(key);
      if (existingIndex === undefined) {
        seen.set(key, unique.length);
        unique.push(item);
      } else {
        duplicateKeys.add(key);
        if (keepLast) unique[existingIndex] = item;
      }
    }

    const removedCount = items.length - unique.length;
    context.reportProgress(100, `Deduplicated ${items.length} → ${unique.length} items`);
    return {
      port: 'main',
      data: {
        ...context.input,
        [itemsField]: unique,
        itemCount: unique.length,
        originalCount: items.length,
        removedCount,
        duplicateKeys: Array.from(duplicateKeys).slice(0, 50),
      },
    };
  },
});

function decodeSeparator(value: string): string {
  return value
    .replace(/\\r\\n/g, '\r\n')
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, '\r')
    .replace(/\\t/g, '\t');
}

export const joinItemsNode: NodeDefinition = defineNode({
  id: 'breefer.joinItems',
  name: 'Join Items',
  version: '1.0.0',
  category: 'Data Transform',
  icon: 'list',
  description: 'Renders an array into one text block using an item template and separator.',
  inputs: [{ name: 'main', type: 'json' }],
  outputs: [
    { name: 'main', type: 'json', description: 'Input with the joined text and item count.' },
  ],
  parameters: [
    {
      name: 'itemsField',
      label: 'Items Field',
      type: 'string',
      required: true,
      defaultValue: 'items',
    },
    {
      name: 'itemTemplate',
      label: 'Item Template',
      type: 'textarea',
      required: true,
      defaultValue: '{{item}}',
      ui: {
        rows: 3,
        supportsTemplates: true,
        helpText:
          'Use {{item}} or {{item.field}} to format each item; {{input.field}} is also available.',
      },
    },
    {
      name: 'separator',
      label: 'Separator',
      type: 'string',
      required: false,
      defaultValue: '\\n',
      ui: { placeholder: '\\n', helpText: 'Use \\n for a new line, or type a literal separator.' },
    },
    {
      name: 'outputField',
      label: 'Output Field',
      type: 'string',
      required: false,
      defaultValue: 'joined',
    },
    {
      name: 'skipEmpty',
      label: 'Skip Empty Rendered Items',
      type: 'boolean',
      required: false,
      defaultValue: true,
    },
  ],
  credentials: [],
  examples: [
    {
      name: 'Format Bullet List',
      workflow: {
        nodes: [
          {
            id: 'join-1',
            type: 'breefer.joinItems',
            name: 'Join Headlines',
            position: { x: 260, y: 120 },
            parameters: {
              itemsField: 'items',
              itemTemplate: '• {{item.title}} — {{item.source}}',
              separator: '\\n',
              outputField: 'bullets',
            },
          },
        ],
        edges: [],
      },
    },
  ],
  async execute(context) {
    const itemsField =
      typeof context.parameters['itemsField'] === 'string' &&
      context.parameters['itemsField'].trim()
        ? context.parameters['itemsField'].trim()
        : 'items';
    const items = requireArray(resolvePath(context.input, itemsField), itemsField);
    const templateRaw = context.parameters['itemTemplate'];
    const itemTemplate =
      typeof templateRaw === 'string' && templateRaw.length > 0 ? templateRaw : '{{item}}';
    const separatorRaw =
      typeof context.parameters['separator'] === 'string' ? context.parameters['separator'] : '\\n';
    const separator = decodeSeparator(separatorRaw);
    const outputField =
      typeof context.parameters['outputField'] === 'string' &&
      context.parameters['outputField'].trim()
        ? context.parameters['outputField'].trim()
        : 'joined';
    const skipEmpty = context.parameters['skipEmpty'] !== false;

    const rendered: string[] = [];
    for (const item of items) {
      const text = interpolateTemplate(itemTemplate, { input: context.input, item });
      if (skipEmpty && text.trim().length === 0) continue;
      rendered.push(text);
    }
    const joined = rendered.join(separator);
    context.reportProgress(100, `Joined ${rendered.length} items`);
    return {
      port: 'main',
      data: { ...context.input, [outputField]: joined, count: rendered.length },
    };
  },
});

export const arrayToolNodes: readonly NodeDefinition[] = [
  editFieldsNode,
  filterItemsNode,
  dedupeItemsNode,
  sortItemsNode,
  aggregateItemsNode,
  joinItemsNode,
  splitOutNode,
];
