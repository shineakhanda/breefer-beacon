import { createHash, createHmac, randomUUID } from 'node:crypto';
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

function describeValue(value: unknown): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint') {
    return String(value);
  }
  if (value === null || value === undefined) return '';
  try {
    return JSON.stringify(value) ?? '';
  } catch {
    return 'unknown value';
  }
}

function parseDateValue(value: unknown): Date {
  if (value === undefined || value === null || value === '') return new Date();
  let date: Date;
  if (typeof value === 'number') date = new Date(value);
  else if (typeof value === 'string') date = new Date(value);
  else date = new Date(Number.NaN);
  if (Number.isNaN(date.getTime())) {
    throw new BeaconError({
      code: 'INVALID_DATE_VALUE',
      category: 'validation',
      message: `Could not parse date value "${describeValue(value)}".`,
      fixHint: 'Use an ISO-8601 string, epoch milliseconds, or a field containing a valid date.',
    });
  }
  return date;
}

function applyOffset(date: Date, amount: number, unit: string, direction: 1 | -1): Date {
  const next = new Date(date.getTime());
  const delta = amount * direction;
  switch (unit) {
    case 'seconds':
      next.setTime(next.getTime() + delta * 1000);
      break;
    case 'minutes':
      next.setTime(next.getTime() + delta * 60_000);
      break;
    case 'hours':
      next.setTime(next.getTime() + delta * 3_600_000);
      break;
    case 'days':
      next.setTime(next.getTime() + delta * 86_400_000);
      break;
    case 'weeks':
      next.setTime(next.getTime() + delta * 7 * 86_400_000);
      break;
    case 'months':
      next.setUTCMonth(next.getUTCMonth() + delta);
      break;
    case 'years':
      next.setUTCFullYear(next.getUTCFullYear() + delta);
      break;
    default:
      next.setTime(next.getTime() + delta);
  }
  return next;
}

function formatDate(date: Date, style: string, locale: string, timeZone: string): string {
  if (style === 'iso') return date.toISOString();
  try {
    if (style === 'date') {
      return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone }).format(date);
    }
    if (style === 'time') {
      return new Intl.DateTimeFormat(locale, { timeStyle: 'medium', timeZone }).format(date);
    }
    if (style === 'locale') {
      return new Intl.DateTimeFormat(locale, {
        dateStyle: 'full',
        timeStyle: 'long',
        timeZone,
      }).format(date);
    }
    return new Intl.DateTimeFormat(locale, {
      dateStyle: 'medium',
      timeStyle: 'medium',
      timeZone,
    }).format(date);
  } catch (err) {
    throw new BeaconError({
      code: 'INVALID_DATE_FORMAT_OPTIONS',
      category: 'validation',
      message: `Invalid locale "${locale}" or time zone "${timeZone}".`,
      fixHint: 'Use a valid IANA time zone such as UTC or Europe/Berlin and a locale like en-US.',
      cause: err,
    });
  }
}

export const dateTimeNode: NodeDefinition = defineNode({
  id: 'breefer.dateTime',
  name: 'Date & Time',
  version: '1.0.0',
  category: 'Data Transform',
  icon: 'clock',
  description: 'Creates, parses, offsets, and formats dates with IANA time zone support.',
  inputs: [{ name: 'main', type: 'json' }],
  outputs: [{ name: 'main', type: 'json', description: 'ISO, epoch, and formatted date values.' }],
  parameters: [
    {
      name: 'operation',
      label: 'Operation',
      type: 'select',
      required: true,
      defaultValue: 'now',
      options: [
        { label: 'Current date & time', value: 'now' },
        { label: 'Add duration', value: 'add' },
        { label: 'Subtract duration', value: 'subtract' },
        { label: 'Format value', value: 'format' },
      ],
    },
    {
      name: 'inputField',
      label: 'Input Date Field',
      type: 'string',
      required: false,
      defaultValue: 'timestamp',
      ui: {
        helpText: 'Dotted field path used for add/subtract/format. Empty uses the current time.',
      },
    },
    {
      name: 'amount',
      label: 'Amount',
      type: 'number',
      required: false,
      defaultValue: 1,
    },
    {
      name: 'unit',
      label: 'Unit',
      type: 'select',
      required: false,
      defaultValue: 'days',
      options: [
        { label: 'Seconds', value: 'seconds' },
        { label: 'Minutes', value: 'minutes' },
        { label: 'Hours', value: 'hours' },
        { label: 'Days', value: 'days' },
        { label: 'Weeks', value: 'weeks' },
        { label: 'Months', value: 'months' },
        { label: 'Years', value: 'years' },
      ],
    },
    {
      name: 'formatStyle',
      label: 'Format Style',
      type: 'select',
      required: false,
      defaultValue: 'iso',
      options: [
        { label: 'ISO-8601', value: 'iso' },
        { label: 'Date', value: 'date' },
        { label: 'Time', value: 'time' },
        { label: 'Date & time', value: 'datetime' },
        { label: 'Long locale', value: 'locale' },
      ],
    },
    {
      name: 'timeZone',
      label: 'Time Zone',
      type: 'string',
      required: false,
      defaultValue: 'UTC',
      ui: { placeholder: 'UTC or Europe/Berlin' },
    },
    {
      name: 'locale',
      label: 'Locale',
      type: 'string',
      required: false,
      defaultValue: 'en-US',
    },
  ],
  credentials: [],
  examples: [
    {
      name: 'Add 24 Hours To Timestamp',
      workflow: {
        nodes: [
          {
            id: 'date-1',
            type: 'breefer.dateTime',
            name: 'Add 24 Hours',
            position: { x: 260, y: 120 },
            parameters: { operation: 'add', inputField: 'timestamp', amount: 24, unit: 'hours' },
          },
        ],
        edges: [],
      },
    },
  ],
  async execute(context) {
    const operation =
      typeof context.parameters['operation'] === 'string' ? context.parameters['operation'] : 'now';
    const inputField =
      typeof context.parameters['inputField'] === 'string' ? context.parameters['inputField'] : '';
    const amount = Number(context.parameters['amount'] ?? 1);
    const unit =
      typeof context.parameters['unit'] === 'string' ? context.parameters['unit'] : 'days';
    const formatStyle =
      typeof context.parameters['formatStyle'] === 'string'
        ? context.parameters['formatStyle']
        : 'iso';
    const timeZone =
      typeof context.parameters['timeZone'] === 'string' && context.parameters['timeZone'].trim()
        ? context.parameters['timeZone'].trim()
        : 'UTC';
    const locale =
      typeof context.parameters['locale'] === 'string' && context.parameters['locale'].trim()
        ? context.parameters['locale'].trim()
        : 'en-US';

    const inputDate = resolvePath(context.input, inputField);
    let date: Date;
    if (operation === 'now') {
      date = new Date();
    } else if (operation === 'add' || operation === 'subtract') {
      const base = parseDateValue(inputDate);
      date = applyOffset(
        base,
        Number.isFinite(amount) ? amount : 0,
        unit,
        operation === 'add' ? 1 : -1,
      );
    } else {
      date = parseDateValue(inputDate);
    }

    const iso = date.toISOString();
    const timestamp = date.getTime();
    const formatted = formatDate(date, formatStyle, locale, timeZone);
    context.reportProgress(100, `Date ${iso}`);
    return {
      port: 'main',
      data: { ...context.input, iso, timestamp, formatted, timeZone, formatStyle },
    };
  },
});

export const hashNode: NodeDefinition = defineNode({
  id: 'breefer.hash',
  name: 'Hash & Encode',
  version: '1.0.0',
  category: 'Utility',
  icon: 'hash',
  description:
    'Computes hashes/HMACs, encodes or decodes Base64/hex/URL text, and generates UUIDs.',
  inputs: [{ name: 'main', type: 'json' }],
  outputs: [
    { name: 'main', type: 'json', description: 'Input with the encoded or hashed result.' },
  ],
  parameters: [
    {
      name: 'operation',
      label: 'Operation',
      type: 'select',
      required: true,
      defaultValue: 'sha256',
      options: [
        { label: 'SHA-256', value: 'sha256' },
        { label: 'SHA-512', value: 'sha512' },
        { label: 'SHA-1', value: 'sha1' },
        { label: 'HMAC-SHA256 (uses Bearer credential token)', value: 'hmac_sha256' },
        { label: 'Base64 encode', value: 'base64_encode' },
        { label: 'Base64 decode', value: 'base64_decode' },
        { label: 'Hex encode', value: 'hex_encode' },
        { label: 'Hex decode', value: 'hex_decode' },
        { label: 'URL encode', value: 'url_encode' },
        { label: 'URL decode', value: 'url_decode' },
        { label: 'Generate UUID v4', value: 'uuid' },
      ],
    },
    {
      name: 'value',
      label: 'Value (templates supported)',
      type: 'textarea',
      required: false,
      defaultValue: '{{input.text}}',
      ui: { rows: 3, supportsTemplates: true },
    },
  ],
  credentials: [
    {
      type: 'http_bearer',
      required: false,
      description: 'Token is used as the HMAC-SHA256 secret for the hmac_sha256 operation.',
    },
  ],
  examples: [
    {
      name: 'SHA-256 Fingerprint',
      workflow: {
        nodes: [
          {
            id: 'hash-1',
            type: 'breefer.hash',
            name: 'Hash Text',
            position: { x: 260, y: 120 },
            parameters: { operation: 'sha256', value: '{{input.text}}' },
          },
        ],
        edges: [],
      },
    },
  ],
  async execute(context) {
    const operation =
      typeof context.parameters['operation'] === 'string'
        ? context.parameters['operation']
        : 'sha256';
    const template =
      typeof context.parameters['value'] === 'string' ? context.parameters['value'] : '';
    const text = interpolateTemplate(template, { input: context.input });

    let result: string;
    switch (operation) {
      case 'sha256':
      case 'sha512':
      case 'sha1':
        result = createHash(operation).update(text, 'utf8').digest('hex');
        break;
      case 'hmac_sha256': {
        const secret = context.credentials['token'];
        if (!secret) {
          throw new BeaconError({
            code: 'HMAC_SECRET_REQUIRED',
            category: 'validation',
            message: 'HMAC-SHA256 requires a Bearer token credential attached to this node.',
            fixHint: 'Create an HTTP Bearer credential and select it in the node inspector.',
          });
        }
        result = createHmac('sha256', secret).update(text, 'utf8').digest('hex');
        break;
      }
      case 'base64_encode':
        result = Buffer.from(text, 'utf8').toString('base64');
        break;
      case 'base64_decode':
        result = Buffer.from(text, 'base64').toString('utf8');
        break;
      case 'hex_encode':
        result = Buffer.from(text, 'utf8').toString('hex');
        break;
      case 'hex_decode':
        result = Buffer.from(text, 'hex').toString('utf8');
        break;
      case 'url_encode':
        result = encodeURIComponent(text);
        break;
      case 'url_decode':
        try {
          result = decodeURIComponent(text);
        } catch {
          throw new BeaconError({
            code: 'INVALID_URL_ENCODING',
            category: 'validation',
            message: 'Value contains invalid percent-encoding.',
            fixHint: 'Pass a properly URL-encoded string or use url_encode upstream.',
          });
        }
        break;
      case 'uuid':
        result = randomUUID();
        break;
      default:
        throw new BeaconError({
          code: 'UNSUPPORTED_HASH_OPERATION',
          category: 'validation',
          message: `Unsupported operation "${operation}".`,
          fixHint: 'Choose one of the operations from the dropdown.',
        });
    }

    context.reportProgress(100, `${operation} complete`);
    return {
      port: 'main',
      data: { ...context.input, result, operation, inputLength: text.length },
    };
  },
});

export const regexExtractNode: NodeDefinition = defineNode({
  id: 'breefer.regex',
  name: 'Regex Extract',
  version: '1.0.0',
  category: 'Data Transform',
  icon: 'regex',
  description:
    'Tests, extracts, or replaces text with regular expressions including named capture groups.',
  inputs: [{ name: 'main', type: 'json' }],
  outputs: [
    { name: 'main', type: 'json', description: 'Matches, capture groups, and replacement text.' },
  ],
  parameters: [
    {
      name: 'mode',
      label: 'Mode',
      type: 'select',
      required: true,
      defaultValue: 'match',
      options: [
        { label: 'First match', value: 'match' },
        { label: 'All matches', value: 'match_all' },
        { label: 'Replace', value: 'replace' },
        { label: 'Test (true/false)', value: 'test' },
      ],
    },
    {
      name: 'value',
      label: 'Input Text (templates supported)',
      type: 'textarea',
      required: true,
      defaultValue: '{{input.text}}',
      ui: { rows: 3, supportsTemplates: true },
    },
    {
      name: 'pattern',
      label: 'Regular Expression',
      type: 'string',
      required: true,
      defaultValue: '([A-Z]{2,}-\\d+)',
      ui: { helpText: 'JavaScript RegExp pattern without surrounding slashes.' },
    },
    {
      name: 'flags',
      label: 'Flags',
      type: 'string',
      required: false,
      defaultValue: 'g',
      ui: { placeholder: 'g, i, m, s, u' },
    },
    {
      name: 'replacement',
      label: 'Replacement (replace mode)',
      type: 'string',
      required: false,
      defaultValue: '',
      ui: { helpText: 'Supports $1, $2, and $<name> capture references.' },
    },
  ],
  credentials: [],
  examples: [
    {
      name: 'Extract Ticket IDs',
      workflow: {
        nodes: [
          {
            id: 'regex-1',
            type: 'breefer.regex',
            name: 'Extract Ticket IDs',
            position: { x: 260, y: 120 },
            parameters: {
              mode: 'match_all',
              value: '{{input.text}}',
              pattern: '[A-Z]{2,}-\\d+',
              flags: 'g',
            },
          },
        ],
        edges: [],
      },
    },
  ],
  async execute(context) {
    const mode =
      typeof context.parameters['mode'] === 'string' ? context.parameters['mode'] : 'match';
    const valueTemplate =
      typeof context.parameters['value'] === 'string' ? context.parameters['value'] : '';
    const text = interpolateTemplate(valueTemplate, { input: context.input });
    const pattern =
      typeof context.parameters['pattern'] === 'string' ? context.parameters['pattern'] : '';
    const rawFlags =
      typeof context.parameters['flags'] === 'string' ? context.parameters['flags'] : '';
    const flags =
      mode === 'match_all' && !rawFlags.includes('g')
        ? `${rawFlags}g`
        : rawFlags.replace(/[^dgimsuvy]/g, '');
    const replacement =
      typeof context.parameters['replacement'] === 'string'
        ? context.parameters['replacement']
        : '';

    let regex: RegExp;
    try {
      regex = new RegExp(pattern, flags);
    } catch (err) {
      throw new BeaconError({
        code: 'INVALID_REGEX',
        category: 'validation',
        message: `Invalid regular expression "${pattern}".`,
        fixHint: 'Check parentheses, character classes, and escape backslashes in the pattern.',
        cause: err,
      });
    }

    let matches: string[] = [];
    let groups: Array<string | null> = [];
    let namedGroups: Record<string, string | null> = {};
    let matched = false;
    let result: string | boolean = '';

    if (mode === 'replace') {
      const replaced = text.replace(regex, replacement);
      result = replaced;
      matched = replaced !== text;
      matches = [text.match(regex)?.[0] ?? ''].filter(Boolean);
      return {
        port: 'main',
        data: {
          ...context.input,
          matched,
          matchCount: matches.length,
          matches,
          groups,
          namedGroups,
          replaced,
          text,
          result: replaced,
        },
      };
    }
    if (mode === 'match_all') {
      for (const match of text.matchAll(regex)) {
        matches.push(match[0]);
        if (matches.length >= 1000) break;
      }
      matched = matches.length > 0;
      const first = regex.exec(text);
      if (first) {
        groups = first.slice(1);
        namedGroups = { ...first.groups };
      } else if (matches.length > 0) {
        const match = text.match(regex);
        if (match) {
          groups = match.slice(1);
          namedGroups = { ...match.groups };
        }
      }
      result = matched ? matches.join(',') : '';
    } else if (mode === 'test') {
      matched = regex.test(text);
      result = matched;
    } else {
      const first = regex.exec(text);
      if (first) {
        matched = true;
        matches = [first[0]];
        groups = first.slice(1);
        namedGroups = { ...first.groups };
        result = first[0];
      } else {
        result = '';
      }
    }

    context.reportProgress(100, `Regex ${mode}: ${matches.length} match(es)`);
    return {
      port: 'main',
      data: {
        ...context.input,
        matched,
        matchCount: matches.length,
        matches,
        groups,
        namedGroups,
        replaced: '',
        text,
        result,
      },
    };
  },
});

function parseCsvText(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  const delimiterChar = delimiter || ',';
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (inQuotes) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }
      continue;
    }
    if (char === '"' && field.length === 0) {
      inQuotes = true;
    } else if (char === delimiterChar) {
      row.push(field);
      field = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') i += 1;
      row.push(field);
      field = '';
      if (row.length > 1 || (row[0] ?? '').length > 0) rows.push(row);
      row = [];
    } else {
      field += char;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

function escapeCsvCell(value: unknown, delimiter: string): string {
  if (value === null || value === undefined) return '';
  const raw = describeValue(value);
  if (raw.includes('"') || raw.includes('\n') || raw.includes('\r') || raw.includes(delimiter)) {
    return `"${raw.replaceAll('"', '""')}"`;
  }
  return raw;
}

export const csvNode: NodeDefinition = defineNode({
  id: 'breefer.csv',
  name: 'CSV Parse / Generate',
  version: '1.0.0',
  category: 'Data Transform',
  icon: 'csv',
  description: 'Parses quoted CSV text into JSON items or serializes an items array back to CSV.',
  inputs: [{ name: 'main', type: 'json' }],
  outputs: [{ name: 'main', type: 'json', description: 'Parsed items or generated CSV text.' }],
  parameters: [
    {
      name: 'operation',
      label: 'Operation',
      type: 'select',
      required: true,
      defaultValue: 'parse',
      options: [
        { label: 'Parse CSV to items', value: 'parse' },
        { label: 'Generate CSV from items', value: 'stringify' },
      ],
    },
    {
      name: 'inputField',
      label: 'Input CSV Field (parse)',
      type: 'string',
      required: false,
      defaultValue: 'csv',
    },
    {
      name: 'itemsField',
      label: 'Items Field (parse/stringify)',
      type: 'string',
      required: false,
      defaultValue: 'items',
    },
    {
      name: 'delimiter',
      label: 'Delimiter',
      type: 'string',
      required: false,
      defaultValue: ',',
    },
    {
      name: 'hasHeader',
      label: 'First Row Is Header',
      type: 'boolean',
      required: false,
      defaultValue: true,
    },
    {
      name: 'columns',
      label: 'Columns (stringify, optional)',
      type: 'string',
      required: false,
      defaultValue: '',
      ui: { placeholder: 'name,score,team' },
    },
  ],
  credentials: [],
  examples: [
    {
      name: 'Parse CSV Text',
      workflow: {
        nodes: [
          {
            id: 'csv-1',
            type: 'breefer.csv',
            name: 'Parse CSV',
            position: { x: 260, y: 120 },
            parameters: {
              operation: 'parse',
              inputField: 'csv',
              itemsField: 'items',
              hasHeader: true,
            },
          },
        ],
        edges: [],
      },
    },
  ],
  async execute(context) {
    const operation =
      typeof context.parameters['operation'] === 'string'
        ? context.parameters['operation']
        : 'parse';
    const itemsField =
      typeof context.parameters['itemsField'] === 'string' &&
      context.parameters['itemsField'].trim()
        ? context.parameters['itemsField'].trim()
        : 'items';
    const delimiter =
      typeof context.parameters['delimiter'] === 'string' && context.parameters['delimiter']
        ? context.parameters['delimiter']
        : ',';
    const hasHeader = context.parameters['hasHeader'] !== false;

    if (operation === 'stringify') {
      const rawItems = resolvePath(context.input, itemsField);
      if (!Array.isArray(rawItems)) {
        throw new BeaconError({
          code: 'CSV_ITEMS_NOT_ARRAY',
          category: 'validation',
          message: `Input field "${itemsField}" must be an array of objects.`,
          fixHint: 'Pass an items array or change the Items Field path.',
        });
      }
      const first = rawItems.find((item) => item && typeof item === 'object') as
        Record<string, unknown> | undefined;
      const columnsParam =
        typeof context.parameters['columns'] === 'string' ? context.parameters['columns'] : '';
      const columns = columnsParam.trim()
        ? columnsParam
            .split(',')
            .map((part) => part.trim())
            .filter(Boolean)
        : first
          ? Object.keys(first)
          : [];
      const lines: string[] = [];
      if (hasHeader && columns.length > 0) {
        lines.push(columns.map((column) => escapeCsvCell(column, delimiter)).join(delimiter));
      }
      for (const item of rawItems) {
        const record: Record<string, unknown> =
          item && typeof item === 'object' ? (item as Record<string, unknown>) : { value: item };
        lines.push(
          columns.map((column) => escapeCsvCell(record[column], delimiter)).join(delimiter),
        );
      }
      const csv = lines.join('\n');
      context.reportProgress(100, `Generated CSV for ${rawItems.length} items`);
      return { port: 'main', data: { ...context.input, csv, count: rawItems.length } };
    }

    const inputField =
      typeof context.parameters['inputField'] === 'string' &&
      context.parameters['inputField'].trim()
        ? context.parameters['inputField'].trim()
        : 'csv';
    const rawCsv = resolvePath(context.input, inputField);
    const text =
      typeof rawCsv === 'string' ? rawCsv : rawCsv === undefined ? '' : JSON.stringify(rawCsv);
    const rows = parseCsvText(text, delimiter);
    const headers =
      hasHeader && rows.length > 0
        ? rows[0]!.map((header, index) => header.trim() || `column${index + 1}`)
        : [];
    const dataRows = hasHeader ? rows.slice(1) : rows;
    const items = dataRows.map((cells) => {
      const item: Record<string, unknown> = {};
      const columns = hasHeader ? headers : cells.map((_, index) => `column${index + 1}`);
      columns.forEach((column, index) => {
        item[column] = cells[index] ?? '';
      });
      return item;
    });
    context.reportProgress(100, `Parsed ${items.length} CSV rows`);
    return {
      port: 'main',
      data: {
        ...context.input,
        [itemsField]: items,
        count: items.length,
        headers: hasHeader ? headers : items[0] ? Object.keys(items[0]) : [],
      },
    };
  },
});

function renderTemplateValue(value: unknown, scope: Record<string, unknown>): unknown {
  if (typeof value === 'string') return interpolateTemplate(value, scope);
  if (Array.isArray(value)) return value.map((item) => renderTemplateValue(item, scope));
  if (value && typeof value === 'object') {
    const output: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      output[key] = renderTemplateValue(entry, scope);
    }
    return output;
  }
  return value;
}

function parseQueryParameter(raw: unknown): Record<string, unknown> {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    return raw as Record<string, unknown>;
  }
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed: unknown = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      return {};
    }
  }
  return {};
}

function stringifyQueryValue(value: unknown): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint') {
    return String(value);
  }
  if (value && typeof value === 'object') return JSON.stringify(value);
  return '';
}

function searchParamsToObject(params: URLSearchParams): Record<string, string | string[]> {
  const output: Record<string, string | string[]> = {};
  for (const [key, value] of params.entries()) {
    const existing = output[key];
    if (existing === undefined) output[key] = value;
    else if (Array.isArray(existing)) existing.push(value);
    else output[key] = [existing, value];
  }
  return output;
}

function parseHttpUrl(raw: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch (err) {
    throw new BeaconError({
      code: 'INVALID_URL',
      category: 'validation',
      message: 'The provided URL is not valid.',
      fixHint: 'Provide a complete URL with an http:// or https:// scheme.',
      cause: err,
    });
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new BeaconError({
      code: 'UNSUPPORTED_URL_PROTOCOL',
      category: 'validation',
      message: `URL protocol "${parsed.protocol}" is not supported.`,
      fixHint: 'Use an http:// or https:// URL.',
    });
  }
  return parsed;
}

export const composeTextNode: NodeDefinition = defineNode({
  id: 'breefer.composeText',
  name: 'Compose Text',
  version: '1.0.0',
  category: 'Utility',
  icon: 'type',
  description: 'Renders a plain-text message or report from input using {{input.field}} templates.',
  inputs: [{ name: 'main', type: 'json' }],
  outputs: [
    { name: 'main', type: 'json', description: 'Input with the rendered text in an output field.' },
  ],
  parameters: [
    {
      name: 'template',
      label: 'Text Template',
      type: 'textarea',
      required: true,
      defaultValue: 'Hello {{input.name}}',
      ui: {
        rows: 5,
        supportsTemplates: true,
        helpText:
          'Use {{input.field}} placeholders. New lines are preserved; arrays and objects render as JSON.',
      },
    },
    {
      name: 'outputField',
      label: 'Output Field',
      type: 'string',
      required: false,
      defaultValue: 'message',
    },
    {
      name: 'trim',
      label: 'Trim Surrounding Whitespace',
      type: 'boolean',
      required: false,
      defaultValue: true,
    },
  ],
  credentials: [],
  examples: [
    {
      name: 'Compose Status Message',
      workflow: {
        nodes: [
          {
            id: 'compose-1',
            type: 'breefer.composeText',
            name: 'Compose Message',
            position: { x: 260, y: 120 },
            parameters: {
              template: 'Deployment {{input.status}}: {{input.service}}',
              outputField: 'message',
              trim: true,
            },
          },
        ],
        edges: [],
      },
    },
  ],
  async execute(context) {
    const template =
      typeof context.parameters['template'] === 'string' ? context.parameters['template'] : '';
    const outputField =
      typeof context.parameters['outputField'] === 'string' &&
      context.parameters['outputField'].trim()
        ? context.parameters['outputField'].trim()
        : 'message';
    const rendered = interpolateTemplate(template, { input: context.input });
    const text = context.parameters['trim'] === false ? rendered : rendered.trim();
    context.reportProgress(100, `Composed ${text.length} characters`);
    return {
      port: 'main',
      data: { ...context.input, [outputField]: text, textLength: text.length },
    };
  },
});

export const urlToolsNode: NodeDefinition = defineNode({
  id: 'breefer.urlTools',
  name: 'URL Builder & Parser',
  version: '1.0.0',
  category: 'Utility',
  icon: 'link',
  description:
    'Builds URLs with encoded query parameters or parses URL components and query values.',
  inputs: [{ name: 'main', type: 'json' }],
  outputs: [
    {
      name: 'main',
      type: 'json',
      description: 'Input with normalized URL, query, and component fields.',
    },
  ],
  parameters: [
    {
      name: 'operation',
      label: 'Operation',
      type: 'select',
      required: true,
      defaultValue: 'build',
      options: [
        { label: 'Build URL from base + query', value: 'build' },
        { label: 'Parse URL components', value: 'parse' },
      ],
    },
    {
      name: 'url',
      label: 'URL (templates supported)',
      type: 'string',
      required: true,
      defaultValue: 'https://example.com/search',
      ui: {
        supportsTemplates: true,
        helpText: 'Base URL for build mode, or the full URL to inspect in parse mode.',
      },
    },
    {
      name: 'query',
      label: 'Query Parameters (JSON object)',
      type: 'json',
      required: false,
      defaultValue: {},
      ui: {
        rows: 4,
        supportsTemplates: true,
        helpText:
          'Build mode only. Values are encoded automatically; array values add repeated parameters.',
      },
    },
  ],
  credentials: [],
  examples: [
    {
      name: 'Build Search URL',
      workflow: {
        nodes: [
          {
            id: 'url-1',
            type: 'breefer.urlTools',
            name: 'Build Search URL',
            position: { x: 260, y: 120 },
            parameters: {
              operation: 'build',
              url: 'https://api.example.com/search',
              query: { q: '{{input.query}}', page: '{{input.page}}' },
            },
          },
        ],
        edges: [],
      },
    },
  ],
  async execute(context) {
    const operation = context.parameters['operation'] === 'parse' ? 'parse' : 'build';
    const rawUrlTemplate =
      typeof context.parameters['url'] === 'string' ? context.parameters['url'] : '';
    const renderedUrl = interpolateTemplate(rawUrlTemplate, { input: context.input }).trim();
    if (!renderedUrl) {
      throw new BeaconError({
        code: 'URL_REQUIRED',
        category: 'validation',
        message: 'A URL is required.',
        fixHint: 'Provide a base URL (build) or a full URL to parse.',
      });
    }
    const parsed = parseHttpUrl(renderedUrl);

    if (operation === 'build') {
      const renderedQuery = renderTemplateValue(parseQueryParameter(context.parameters['query']), {
        input: context.input,
      }) as Record<string, unknown>;
      for (const [key, value] of Object.entries(renderedQuery)) {
        if (!key.trim() || value === undefined || value === null) continue;
        parsed.searchParams.delete(key);
        if (Array.isArray(value)) {
          for (const entry of value) {
            if (entry === undefined || entry === null) continue;
            parsed.searchParams.append(key, stringifyQueryValue(entry));
          }
        } else {
          parsed.searchParams.set(key, stringifyQueryValue(value));
        }
      }
    }

    const href = parsed.toString();
    context.reportProgress(100, `URL ${operation} complete`);
    return {
      port: 'main',
      data: {
        ...context.input,
        operation,
        url: href,
        href,
        origin: parsed.origin,
        protocol: parsed.protocol.replace(/:$/, ''),
        host: parsed.host,
        hostname: parsed.hostname,
        port: parsed.port,
        pathname: parsed.pathname,
        search: parsed.search,
        query: searchParamsToObject(parsed.searchParams),
        hash: parsed.hash,
      },
    };
  },
});

export const textToolNodes: readonly NodeDefinition[] = [
  dateTimeNode,
  hashNode,
  regexExtractNode,
  csvNode,
  composeTextNode,
  urlToolsNode,
];
