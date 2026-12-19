import type { WorkflowDefinition, WorkflowEdge, WorkflowNode } from '@breefer/core';
import { BeaconError } from '@breefer/core';
import type { NodePort } from '@breefer/sdk';

export interface N8nImportStats {
  totalNodes: number;
  mappedNodes: number;
  placeholderNodes: number;
  skippedNodes: number;
  importedEdges: number;
  warnings: number;
}

export interface N8nImportResult {
  name: string;
  description: string;
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
  settings: WorkflowDefinition['settings'];
  warnings: string[];
  stats: N8nImportStats;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function asString(value: unknown, fallback = ''): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return fallback;
}

function slugify(value: string): string {
  const slug = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return slug || 'node';
}

function dedupeWarnings(warnings: string[]): string[] {
  return Array.from(new Set(warnings));
}

/**
 * Detects whether a parsed document is an n8n workflow export.
 */
export function looksLikeN8nWorkflow(value: unknown): boolean {
  const rec = asRecord(value);
  if (!rec) return false;
  if (!Array.isArray(rec['nodes'])) return false;
  const connections = asRecord(rec['connections']);
  if (!connections) return false;
  const hasN8nTypes = rec['nodes'].some((node) => {
    const nodeRec = asRecord(node);
    const type = nodeRec ? asString(nodeRec['type']) : '';
    return type.startsWith('n8n-nodes-base.') || type.startsWith('@n8n/');
  });
  if (hasN8nTypes) return true;
  // Older/custom exports may not use the n8n-nodes-base namespace yet still use connections.
  return !('edges' in rec);
}

/**
 * Converts n8n `={{ $json.field }}` expressions into Breefer `{{input.field}}` templates.
 */
export function convertN8nExpression(input: string): string {
  let out = input.replace(
    /\{\{\s*\$json((?:\.[A-Za-z_$][\w$]*|\[['"][^'"]+['"]\])*)\s*\}\}/g,
    (_match, path: string) => {
      const normalized = path ? path.replace(/\[['"]([^'"]+)['"]\]/g, '.$1') : '';
      return `{{input${normalized}}}`;
    },
  );
  // n8n uses a leading "=" to mark expression-enabled fields.
  if (out.startsWith('=')) out = out.slice(1);
  return out;
}

function convertDeep(value: unknown): unknown {
  if (typeof value === 'string') return convertN8nExpression(value);
  if (Array.isArray(value)) return value.map(convertDeep);
  const rec = asRecord(value);
  if (rec) {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(rec)) {
      out[key] = convertDeep(val);
    }
    return out;
  }
  return value;
}

function parsePosition(raw: unknown, index: number): { x: number; y: number } {
  if (Array.isArray(raw)) {
    const x = Number(raw[0]);
    const y = Number(raw[1]);
    if (Number.isFinite(x) && Number.isFinite(y)) {
      return { x: Math.max(0, Math.round(x)), y: Math.max(0, Math.round(y)) };
    }
  }
  const rec = asRecord(raw);
  if (rec) {
    const x = Number(rec['x']);
    const y = Number(rec['y']);
    if (Number.isFinite(x) && Number.isFinite(y)) {
      return { x: Math.max(0, Math.round(x)), y: Math.max(0, Math.round(y)) };
    }
  }
  return { x: 80 + (index % 4) * 280, y: 100 + Math.floor(index / 4) * 160 };
}

function findConditionObject(value: unknown): Record<string, unknown> | null {
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findConditionObject(item);
      if (found) return found;
    }
    return null;
  }
  const rec = asRecord(value);
  if (!rec) return null;
  if ('leftValue' in rec || 'rightValue' in rec) return rec;
  for (const key of ['conditions', 'condition', 'rules', 'values']) {
    if (key in rec) {
      const found = findConditionObject(rec[key]);
      if (found) return found;
    }
  }
  return null;
}

const OPERATOR_MAP: Record<string, string> = {
  equal: 'equals',
  equals: 'equals',
  notequal: 'not_equals',
  notequals: 'not_equals',
  contains: 'contains',
  startswith: 'starts_with',
  larger: 'gt',
  largerorequal: 'gt',
  gt: 'gt',
  smaller: 'lt',
  smallerorequal: 'lt',
  lt: 'lt',
  exists: 'exists',
  notempty: 'exists',
  isnotempty: 'exists',
};

function mapHttpRequest(
  params: Record<string, unknown>,
  warnings: string[],
): Record<string, unknown> {
  const methodRaw = asString(params['method'] ?? params['requestMethod'], 'GET').toUpperCase();
  const allowedMethods = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];
  const method = allowedMethods.includes(methodRaw) ? methodRaw : 'GET';
  if (!allowedMethods.includes(methodRaw)) {
    warnings.push(`HTTP method "${methodRaw}" is not supported; mapped to GET.`);
  }

  let url = convertN8nExpression(asString(params['url'], ''));
  const headers: Record<string, string> = {};

  const headerParameters = asRecord(params['headerParameters']);
  const headerList = headerParameters ? headerParameters['parameters'] : undefined;
  if (Array.isArray(headerList)) {
    for (const item of headerList) {
      const rec = asRecord(item);
      if (!rec) continue;
      const name = asString(rec['name']).trim();
      if (!name) continue;
      headers[name] = convertN8nExpression(asString(rec['value']));
    }
  } else {
    const headerObj = asRecord(params['headers']);
    if (headerObj) {
      for (const [key, val] of Object.entries(headerObj)) {
        headers[key] = convertN8nExpression(asString(val));
      }
    }
  }

  const queryParameters = asRecord(params['queryParameters']);
  const queryList = queryParameters ? queryParameters['parameters'] : undefined;
  if (Array.isArray(queryList)) {
    const queryParts: string[] = [];
    for (const item of queryList) {
      const rec = asRecord(item);
      if (!rec) continue;
      const name = asString(rec['name']);
      if (!name) continue;
      queryParts.push(
        `${encodeURIComponent(name)}=${encodeURIComponent(convertN8nExpression(asString(rec['value'])))}`,
      );
    }
    if (queryParts.length > 0) {
      url += `${url.includes('?') ? '&' : '?'}${queryParts.join('&')}`;
    }
  }

  let body: unknown;
  if (params['sendBody'] !== false) {
    const bodyParameters = asRecord(params['bodyParameters']);
    const bodyList = bodyParameters ? bodyParameters['parameters'] : undefined;
    if (Array.isArray(bodyList)) {
      const bodyObj: Record<string, unknown> = {};
      for (const item of bodyList) {
        const rec = asRecord(item);
        if (!rec) continue;
        const name = asString(rec['name']);
        if (!name) continue;
        bodyObj[name] = convertDeep(rec['value']);
      }
      body = bodyObj;
    } else if (params['body'] !== undefined && params['body'] !== null) {
      const rawBody = params['body'];
      if (typeof rawBody === 'string') {
        const converted = convertN8nExpression(rawBody);
        try {
          body = JSON.parse(converted) as unknown;
        } catch {
          body = { body: converted };
        }
      } else {
        body = convertDeep(rawBody);
      }
    }
  }

  const parameters: Record<string, unknown> = { method, url };
  if (Object.keys(headers).length > 0) parameters['headers'] = headers;
  if (body !== undefined) parameters['body'] = body;

  const options = asRecord(params['options']);
  const timeout = options ? Number(options['timeout']) : NaN;
  if (Number.isFinite(timeout) && timeout > 0) {
    parameters['timeoutMs'] = Math.min(120_000, Math.max(100, Math.round(timeout)));
  } else {
    parameters['timeoutMs'] = 15_000;
  }

  if (typeof params['authentication'] === 'string' && params['authentication'] !== 'none') {
    warnings.push(
      `HTTP authentication "${params['authentication']}" is stored separately in n8n; bind a credential in Breefer.`,
    );
  }
  return parameters;
}

function mapSetNode(params: Record<string, unknown>, warnings: string[]): Record<string, unknown> {
  const assignments: Array<{ name: string; value: unknown }> = [];

  const assignmentsRec = asRecord(params['assignments']);
  const assignList = assignmentsRec
    ? assignmentsRec['assignments']
    : Array.isArray(params['assignments'])
      ? params['assignments']
      : undefined;
  if (Array.isArray(assignList)) {
    for (const item of assignList) {
      const rec = asRecord(item);
      if (rec && typeof rec['name'] === 'string' && rec['name'].trim().length > 0) {
        assignments.push({ name: rec['name'], value: rec['value'] });
      }
    }
  }

  const valuesRec = asRecord(params['values']);
  if (valuesRec) {
    for (const kind of ['string', 'number', 'boolean']) {
      const list = valuesRec[kind];
      if (!Array.isArray(list)) continue;
      for (const item of list) {
        const rec = asRecord(item);
        if (rec && typeof rec['name'] === 'string' && rec['name'].trim().length > 0) {
          assignments.push({ name: rec['name'], value: rec['value'] });
        }
      }
    }
  }

  if (assignments.length === 0) {
    warnings.push('Set node assignments could not be mapped; using passthrough Code node.');
    return {
      type: 'breefer.codeEval',
      parameters: { code: 'return input;', timeoutMs: 500 },
      placeholder: true,
    };
  }

  const template: Record<string, unknown> = {};
  for (const assignment of assignments) {
    template[assignment.name] = convertDeep(assignment.value);
  }
  if (params['includeOtherFields'] === true) {
    warnings.push(
      'Set node with "include other fields" is mapped to JSON Transform (upstream fields are replaced).',
    );
  }
  return { type: 'breefer.jsonTransform', parameters: { template } };
}

function mapIfNode(params: Record<string, unknown>, warnings: string[]): Record<string, unknown> {
  const condition = findConditionObject(params['conditions']) ?? findConditionObject(params);
  if (!condition) {
    warnings.push(
      'IF node condition could not be parsed; defaulting to an equals check on {{input}}.',
    );
  }
  const leftRaw = condition ? condition['leftValue'] : undefined;
  const rightRaw = condition ? condition['rightValue'] : undefined;
  const operatorRec = condition ? asRecord(condition['operator']) : null;
  const operatorName = (
    operatorRec ? asString(operatorRec['operation'] ?? operatorRec['type'], 'equal') : 'equal'
  ).toLowerCase();
  const operator = OPERATOR_MAP[operatorName] ?? 'equals';
  const leftValue = leftRaw !== undefined ? convertN8nExpression(asString(leftRaw)) : '{{input}}';
  const rightValue = rightRaw !== undefined ? convertN8nExpression(asString(rightRaw)) : '';
  return {
    leftValue: leftValue || '{{input}}',
    operator,
    rightValue,
  };
}

function mapSwitchNode(
  params: Record<string, unknown>,
  warnings: string[],
): Record<string, unknown> {
  let expression = '{{input}}';
  let expressionSet = false;
  const cases: string[] = [];

  const rulesRec = asRecord(params['rules']);
  const ruleList = Array.isArray(rulesRec?.['values'])
    ? rulesRec['values']
    : Array.isArray(params['rules'])
      ? params['rules']
      : [];
  if (Array.isArray(ruleList)) {
    for (const rule of ruleList) {
      const rec = asRecord(rule);
      if (!rec) continue;
      const condition = findConditionObject(rec);
      if (condition) {
        if (!expressionSet) {
          expression = convertN8nExpression(asString(condition['leftValue'] ?? '{{ $json }}'));
          expressionSet = true;
        }
        if (rec['renameOutput'] === true) {
          cases.push(asString(rec['outputKey'] ?? condition['rightValue'] ?? ''));
        } else {
          const right = condition['rightValue'];
          if (right !== undefined) cases.push(convertN8nExpression(asString(right)));
        }
      } else {
        const value = rec['value'] ?? rec['value2'] ?? rec['rightValue'];
        if (value !== undefined) cases.push(convertN8nExpression(asString(value)));
      }
    }
  }

  if (cases.length === 0) {
    const value1 = params['value1'] ?? params['value'];
    if (value1 !== undefined) {
      expression = convertN8nExpression(asString(value1));
      expressionSet = true;
    }
    for (const key of ['value2', 'value3', 'value4']) {
      const val = params[key];
      if (val !== undefined && asString(val).length > 0) {
        cases.push(convertN8nExpression(asString(val)));
      }
    }
  }

  if (cases.length > 3) {
    warnings.push(
      'Switch node has more than 3 cases; extra cases are mapped to the default branch.',
    );
  }
  warnings.push('Switch node mapping is approximate; verify case values and output wiring.');

  const out: Record<string, unknown> = { expression };
  cases.slice(0, 3).forEach((value, index) => {
    out[`case${index + 1}Value`] = value;
  });
  return out;
}

function convertN8nCode(userCode: string): string {
  return [
    'const $json = input;',
    'const $input = { all: () => [{ json: input }], first: () => ({ json: input }), item: { json: input } };',
    'const items = [{ json: input }];',
    'const __runN8nCode = () => {',
    userCode,
    '};',
    'const __out = __runN8nCode();',
    'const __arr = Array.isArray(__out) ? __out : [__out];',
    'const normalized = __arr.map((x) => (x && typeof x === "object" && "json" in x ? x.json : x));',
    'return { items: normalized, data: normalized, first: normalized[0] ?? null };',
  ].join('\n');
}

function mapLlmNode(
  type: string,
  params: Record<string, unknown>,
  warnings: string[],
): Record<string, unknown> {
  let provider = 'openai_compatible';
  let defaultModel = 'gpt-4o-mini';
  if (type.includes('anthropic') || type.includes('claude')) {
    provider = 'claude';
    defaultModel = 'claude-3-5-sonnet-latest';
  } else if (type.includes('gemini') || type.includes('google')) {
    provider = 'gemini';
    defaultModel = 'gemini-2.5-flash';
  } else if (type.includes('ollama')) {
    provider = 'openai_compatible';
    defaultModel = 'llama3.2:latest';
  }

  const model =
    asString(params['model'] ?? params['modelName'] ?? params['modelId'], defaultModel) ||
    defaultModel;

  let userPrompt = '{{input}}';
  const promptCandidates = [params['prompt'], params['text'], params['userPrompt']];
  for (const candidate of promptCandidates) {
    if (typeof candidate === 'string' && candidate.trim().length > 0) {
      userPrompt = convertN8nExpression(candidate);
      break;
    }
  }
  const messages = params['messages'];
  if (userPrompt === '{{input}}' && Array.isArray(messages)) {
    const items = messages as unknown[];
    for (const msg of [...items].reverse()) {
      const rec = asRecord(msg);
      const content = rec ? rec['content'] : undefined;
      if (typeof content === 'string' && content.trim().length > 0) {
        userPrompt = convertN8nExpression(content);
        break;
      }
      if (Array.isArray(content)) {
        const text = content
          .map((part) => {
            const p = asRecord(part);
            return p && typeof p['text'] === 'string' ? p['text'] : '';
          })
          .filter(Boolean)
          .join('\n');
        if (text) {
          userPrompt = convertN8nExpression(text);
          break;
        }
      }
    }
  }

  warnings.push(
    'LLM node credentials are not included in n8n exports; bind a credential in Breefer and verify the prompt.',
  );

  return {
    provider,
    model,
    customModel: model,
    userPrompt,
    systemPrompt:
      typeof params['systemMessage'] === 'string'
        ? convertN8nExpression(params['systemMessage'])
        : '',
    temperature:
      typeof params['temperature'] === 'number'
        ? Math.min(2, Math.max(0, params['temperature']))
        : 0.2,
    maxTokens:
      typeof params['maxTokens'] === 'number' && params['maxTokens'] > 0
        ? Math.min(65_536, Math.round(params['maxTokens']))
        : 1024,
    stream: false,
    jsonMode: false,
  };
}

function mapScheduleNode(
  params: Record<string, unknown>,
  warnings: string[],
): Record<string, unknown> {
  let intervalSeconds = 300;
  let found = false;

  const rule = asRecord(params['rule']);
  const intervals = rule ? rule['interval'] : undefined;
  if (Array.isArray(intervals) && intervals.length > 0) {
    const rec = asRecord(intervals[0]);
    if (rec) {
      const field = asString(rec['field'], 'minutes').toLowerCase();
      let amount = Number(rec['interval']);
      if (!Number.isFinite(amount) || amount <= 0) {
        for (const key of ['seconds', 'minutes', 'hours', 'days']) {
          const candidate = Number(rec[key] ?? rec[`${key}Interval`]);
          if (Number.isFinite(candidate) && candidate > 0) {
            amount = candidate;
            break;
          }
        }
      }
      if (Number.isFinite(amount) && amount > 0) {
        found = true;
        if (field.startsWith('second')) intervalSeconds = amount;
        else if (field.startsWith('minute')) intervalSeconds = amount * 60;
        else if (field.startsWith('hour')) intervalSeconds = amount * 3600;
        else if (field.startsWith('day')) intervalSeconds = amount * 86_400;
        else intervalSeconds = amount * 60;
      }
    }
  }

  if (!found && params['triggerTimes'] !== undefined) {
    warnings.push(
      'n8n cron trigger times cannot be represented exactly; mapped to a fixed intervalSeconds. Review the schedule.',
    );
  }

  return {
    intervalSeconds: Math.min(604_800, Math.max(5, Math.round(intervalSeconds))),
    runOnStart: false,
  };
}

interface InternalMapping {
  type: string;
  parameters: Record<string, unknown>;
  placeholder: boolean;
  warning?: string;
}

function mapN8nNode(node: Record<string, unknown>): InternalMapping {
  const rawType = asString(node['type']);
  const type = rawType.toLowerCase();
  const params = asRecord(node['parameters']) ?? {};
  const warnings: string[] = [];

  const codeEval = (code: string, timeoutMs = 1000): InternalMapping => ({
    type: 'breefer.codeEval',
    parameters: { code, timeoutMs },
    placeholder: false,
  });

  if (
    type === 'n8n-nodes-base.manualtrigger' ||
    type === 'n8n-nodes-base.start' ||
    type === 'n8n-nodes-base.executeworkflowtrigger'
  ) {
    return {
      type: 'breefer.manualTrigger',
      parameters: { defaultPayload: {} },
      placeholder: false,
    };
  }

  if (type === 'n8n-nodes-base.webhook') {
    let method = asString(params['httpMethod'] ?? params['method'], 'POST').toUpperCase();
    if (method !== 'GET' && method !== 'POST') {
      warnings.push(`Webhook method "${method}" mapped to POST.`);
      method = 'POST';
    }
    if (params['path'] !== undefined) {
      warnings.push(
        'n8n webhook paths are replaced by Breefer route /api/webhooks/:workflowId; update callers.',
      );
    }
    return {
      type: 'breefer.webhookTrigger',
      parameters: { httpMethod: method },
      placeholder: false,
      ...(warnings.length > 0 ? { warning: warnings.join(' ') } : {}),
    };
  }

  if (type === 'n8n-nodes-base.scheduletrigger' || type === 'n8n-nodes-base.cron') {
    const mapped = mapScheduleNode(params, warnings);
    return {
      type: 'breefer.scheduleTrigger',
      parameters: mapped,
      placeholder: false,
      ...(warnings.length > 0 ? { warning: warnings.join(' ') } : {}),
    };
  }

  if (type === 'n8n-nodes-base.httprequest') {
    const mapped = mapHttpRequest(params, warnings);
    return {
      type: 'breefer.httpRequest',
      parameters: mapped,
      placeholder: false,
      ...(warnings.length > 0 ? { warning: warnings.join(' ') } : {}),
    };
  }

  if (type === 'n8n-nodes-base.set' || type === 'n8n-nodes-base.editfields') {
    const mapped = mapSetNode(params, warnings);
    return {
      type: asString(mapped['type'], 'breefer.jsonTransform'),
      parameters: asRecord(mapped['parameters']) ?? {},
      placeholder: mapped['placeholder'] === true,
      ...(warnings.length > 0 ? { warning: warnings.join(' ') } : {}),
    };
  }

  if (type === 'n8n-nodes-base.if' || type === 'n8n-nodes-base.filter') {
    const mapped = mapIfNode(params, warnings);
    return {
      type: 'breefer.ifCondition',
      parameters: mapped,
      placeholder: false,
      ...(warnings.length > 0 ? { warning: warnings.join(' ') } : {}),
    };
  }

  if (type === 'n8n-nodes-base.switch' || type === 'n8n-nodes-base.router') {
    const mapped = mapSwitchNode(params, warnings);
    return {
      type: 'breefer.switchRouter',
      parameters: mapped,
      placeholder: false,
      ...(warnings.length > 0 ? { warning: warnings.join(' ') } : {}),
    };
  }

  if (type === 'n8n-nodes-base.merge' || type === 'n8n-nodes-base.comparemerge') {
    return { type: 'breefer.mergeCombine', parameters: { mode: 'shallow' }, placeholder: false };
  }

  if (type === 'n8n-nodes-base.wait') {
    const amount = Number(params['amount'] ?? 1);
    const unit = asString(params['unit'] ?? params['unit'] ?? 'seconds').toLowerCase();
    let delayMs = 1000;
    if (Number.isFinite(amount) && amount > 0) {
      if (unit.startsWith('ms') || unit.includes('millisecond')) delayMs = amount;
      else if (unit.startsWith('second')) delayMs = amount * 1000;
      else if (unit.startsWith('minute')) delayMs = amount * 60_000;
      else if (unit.startsWith('hour')) delayMs = amount * 3_600_000;
      else if (unit.startsWith('day')) delayMs = amount * 86_400_000;
    }
    return {
      type: 'breefer.delayWait',
      parameters: { delayMs: Math.min(300_000, Math.max(10, Math.round(delayMs))) },
      placeholder: false,
    };
  }

  if (type === 'n8n-nodes-base.code' || type === 'n8n-nodes-base.function') {
    const userCode = asString(
      params['jsCode'] ?? params['functionCode'] ?? params['code'],
      'return items;',
    );
    warnings.push(
      'Code node converted from n8n helpers ($input/$json/items); review custom logic and test the node.',
    );
    return {
      type: 'breefer.codeEval',
      parameters: { code: convertN8nCode(userCode), timeoutMs: 1500 },
      placeholder: false,
      ...(warnings.length > 0 ? { warning: warnings.join(' ') } : {}),
    };
  }

  if (
    type === 'n8n-nodes-base.splitinbatches' ||
    type === 'n8n-nodes-base.loopoveritems' ||
    type === 'n8n-nodes-base.loop'
  ) {
    warnings.push(
      'Loop/Batch node mapped to For Each map operation; iterative looping is not replicated exactly.',
    );
    const batchSize = Number(params['batchSize']);
    return {
      type: 'breefer.loopForEach',
      parameters: {
        itemsPath: asString(params['itemsPath'] ?? params['field'], 'items') || 'items',
        itemTemplate: '{{item}}',
        maxIterations: Number.isFinite(batchSize)
          ? Math.min(1000, Math.max(1, Math.round(batchSize)))
          : 100,
      },
      placeholder: false,
      ...(warnings.length > 0 ? { warning: warnings.join(' ') } : {}),
    };
  }

  if (type === 'n8n-nodes-base.noop') {
    return {
      type: 'breefer.codeEval',
      parameters: { code: 'return input;', timeoutMs: 500 },
      placeholder: false,
    };
  }

  if (type === 'n8n-nodes-base.stopanderror') {
    const message = convertN8nExpression(
      asString(params['errorMessage'], 'Stopped by n8n Stop And Error node'),
    );
    return codeEval(`throw new Error(${JSON.stringify(message)});`);
  }

  if (type === 'n8n-nodes-base.respondtowebhook') {
    warnings.push(
      'Respond to Webhook mapped to passthrough; Breefer webhooks return 202 and run asynchronously.',
    );
    return {
      type: 'breefer.codeEval',
      parameters: { code: 'return input;', timeoutMs: 500 },
      placeholder: true,
    };
  }

  if (
    type.includes('openai') ||
    type.includes('anthropic') ||
    type.includes('claude') ||
    type.includes('gemini') ||
    type.includes('ollama') ||
    type.includes('lmchat')
  ) {
    const mapped = mapLlmNode(type, params, warnings);
    return {
      type: 'breefer.llmChat',
      parameters: mapped,
      placeholder: false,
      ...(warnings.length > 0 ? { warning: warnings.join(' ') } : {}),
    };
  }

  return {
    type: 'breefer.codeEval',
    parameters: { code: 'return input;', timeoutMs: 500 },
    placeholder: true,
    warning: `Unsupported n8n node type "${rawType}" mapped to passthrough Code node; replace it with a Breefer node.`,
  };
}

function inputsForType(type: string): NodePort[] {
  if (
    type === 'breefer.manualTrigger' ||
    type === 'breefer.webhookTrigger' ||
    type === 'breefer.scheduleTrigger'
  ) {
    return [];
  }
  return [{ name: 'main', type: 'json' }];
}

function sourcePortForType(type: string, outputIndex: number): string {
  if (type === 'breefer.ifCondition') {
    return outputIndex === 0 ? 'true' : 'false';
  }
  if (type === 'breefer.switchRouter') {
    if (outputIndex === 0) return 'case1';
    if (outputIndex === 1) return 'case2';
    if (outputIndex === 2) return 'case3';
    return 'default';
  }
  return 'main';
}

export function convertN8nWorkflow(
  document: unknown,
  options: { name?: string } = {},
): N8nImportResult {
  if (!looksLikeN8nWorkflow(document)) {
    throw new BeaconError({
      code: 'NOT_N8N_WORKFLOW',
      category: 'validation',
      message: 'The provided document is not an n8n workflow export.',
      fixHint:
        'Export your workflow from n8n as JSON (it contains "nodes" and "connections") and import it again.',
    });
  }

  const rec = document as Record<string, unknown>;
  const rawNodes = Array.isArray(rec['nodes']) ? rec['nodes'] : [];
  const connections = asRecord(rec['connections']) ?? {};
  const warnings: string[] = [];

  const nodes: WorkflowNode[] = [];
  const nodeIdByName = new Map<string, string>();
  const mappedByN8nName = new Map<string, { type: string; inputs: NodePort[] }>();

  let mappedNodes = 0;
  let placeholderNodes = 0;
  let skippedNodes = 0;

  const usedIds = new Set<string>();

  rawNodes.forEach((raw, index) => {
    const nodeRec = asRecord(raw);
    if (!nodeRec) {
      skippedNodes += 1;
      warnings.push(`Skipped invalid node entry at index ${index}.`);
      return;
    }
    const name = asString(nodeRec['name'], `Node ${index + 1}`);
    if (nodeRec['disabled'] === true) {
      skippedNodes += 1;
      warnings.push(`Skipped disabled node "${name}".`);
      return;
    }

    const mapping = mapN8nNode(nodeRec);
    if (mapping.warning) {
      warnings.push(`Node "${name}": ${mapping.warning}`);
    }

    let id = `n8n-node-${index + 1}-${slugify(name)}`;
    let suffix = 1;
    while (usedIds.has(id)) {
      suffix += 1;
      id = `n8n-node-${index + 1}-${slugify(name)}-${suffix}`;
    }
    usedIds.add(id);

    const position = parsePosition(nodeRec['position'], index);
    nodes.push({
      id,
      type: mapping.type,
      name,
      position,
      parameters: mapping.parameters,
    });

    nodeIdByName.set(name, id);
    mappedByN8nName.set(name, { type: mapping.type, inputs: inputsForType(mapping.type) });

    if (mapping.placeholder) placeholderNodes += 1;
    else mappedNodes += 1;
  });

  const edges: WorkflowEdge[] = [];
  const seenEdges = new Set<string>();

  for (const [sourceName, connectionRaw] of Object.entries(connections)) {
    const sourceId = nodeIdByName.get(sourceName);
    const sourceMapped = mappedByN8nName.get(sourceName);
    if (!sourceId || !sourceMapped) {
      warnings.push(`Skipped connections from missing or disabled node "${sourceName}".`);
      continue;
    }
    const connection = asRecord(connectionRaw);
    const main = connection ? connection['main'] : undefined;
    if (!Array.isArray(main)) continue;

    main.forEach((outputs, outputIndex) => {
      if (!Array.isArray(outputs)) return;
      const sourcePort = sourcePortForType(sourceMapped.type, outputIndex);
      for (const target of outputs) {
        const targetRec = asRecord(target);
        if (!targetRec) continue;
        const targetName = asString(targetRec['node']);
        const targetId = nodeIdByName.get(targetName);
        const targetMapped = mappedByN8nName.get(targetName);
        if (!targetId || !targetMapped) {
          warnings.push(
            `Skipped edge from "${sourceName}" to missing or disabled node "${targetName}".`,
          );
          continue;
        }
        if (targetMapped.inputs.length === 0) {
          warnings.push(
            `Skipped edge into trigger node "${targetName}" (triggers have no inputs).`,
          );
          continue;
        }
        const targetPort = targetMapped.inputs[0]?.name ?? 'main';
        const dedupe = `${sourceId}|${sourcePort}|${targetId}|${targetPort}`;
        if (seenEdges.has(dedupe)) continue;
        seenEdges.add(dedupe);
        edges.push({
          id: `n8n-edge-${edges.length + 1}`,
          sourceNodeId: sourceId,
          sourcePort,
          targetNodeId: targetId,
          targetPort,
        });
      }
    });
  }

  const finalWarnings = dedupeWarnings(warnings);

  return {
    name: options.name ?? asString(rec['name'], 'Imported n8n workflow'),
    description: asString(
      rec['description'],
      `Imported from n8n with ${nodes.length} node(s) and ${edges.length} connection(s).`,
    ),
    nodes,
    edges,
    settings: {},
    warnings: finalWarnings,
    stats: {
      totalNodes: rawNodes.length,
      mappedNodes,
      placeholderNodes,
      skippedNodes,
      importedEdges: edges.length,
      warnings: finalWarnings.length,
    },
  };
}
