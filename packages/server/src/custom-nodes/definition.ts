import vm from 'node:vm';
import { BeaconError, interpolateTemplate, toBeaconError } from '@breefer/core';
import { defineNode, type NodeDefinition, type NodeExecutionContext } from '@breefer/sdk';
import { assertSafeOutboundUrl } from '@breefer/node-http-request';
import type { CustomNodeRecord } from './types.js';

function normalizeOutput(
  record: CustomNodeRecord,
  raw: unknown,
): { port: string; data: Record<string, unknown> } {
  const outputs = record.outputs;
  const fallbackPort = outputs[0]?.name ?? 'main';

  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const obj = raw as Record<string, unknown>;
    const candidatePort = obj['port'];
    const candidateData = obj['data'];
    if (
      typeof candidatePort === 'string' &&
      outputs.some((p) => p.name === candidatePort) &&
      candidateData !== null &&
      typeof candidateData === 'object' &&
      !Array.isArray(candidateData)
    ) {
      return { port: candidatePort, data: candidateData as Record<string, unknown> };
    }
    return { port: fallbackPort, data: obj };
  }
  if (Array.isArray(raw)) {
    return { port: fallbackPort, data: { items: raw } };
  }
  return { port: fallbackPort, data: { result: raw ?? null } };
}

function awaitWithBudget(
  promise: Promise<unknown>,
  timeoutMs: number,
  signal: AbortSignal,
  nodeLabel: string,
): Promise<unknown> {
  return new Promise((resolve, reject) => {
    let settled = false;

    const finish = (callback: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal.removeEventListener('abort', onAbort);
      callback();
    };
    function onAbort(): void {
      finish(() =>
        reject(
          new BeaconError({
            code: 'CUSTOM_NODE_CANCELLED',
            category: 'cancelled',
            message: `Custom node "${nodeLabel}" execution was cancelled.`,
            fixHint: 'Re-run the workflow when ready.',
          }),
        ),
      );
    }

    const timer = setTimeout(
      () =>
        finish(() =>
          reject(
            new BeaconError({
              code: 'CUSTOM_NODE_TIMEOUT',
              category: 'timeout',
              message: `Custom node "${nodeLabel}" exceeded its ${timeoutMs}ms timeout.`,
              fixHint: 'Increase timeoutMs or optimize the custom node code.',
              retryable: true,
            }),
          ),
        ),
      timeoutMs,
    );

    if (signal.aborted) {
      onAbort();
      return;
    }
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (value) => finish(() => resolve(value)),
      (err: unknown) =>
        finish(() =>
          reject(
            err instanceof Error
              ? err
              : new BeaconError({
                  code: 'CUSTOM_NODE_FAILED',
                  category: 'unknown',
                  message: typeof err === 'string' ? err : 'Custom node promise rejected.',
                  fixHint: 'Check the custom node code and inputs.',
                }),
          ),
        ),
    );
  });
}

/**
 * Builds a live NodeDefinition from a persisted custom node record.
 *
 * The node code runs inside a `node:vm` context with:
 * - `input`, `parameters`, and `credentials` objects
 * - `helpers.interpolate(template, scope?)`
 * - `helpers.fetch(url, init?)` (SSRF-protected, JSON-friendly response)
 * - `helpers.sleep(ms)`
 * - `console.log/info/warn/error`
 *
 * The code must return a plain JSON-serializable object, or `{ port, data }` to
 * route to a specific output port.
 */
export function buildCustomNodeDefinition(record: CustomNodeRecord): NodeDefinition {
  const scriptSource = `(async function(input, parameters, credentials, helpers, console) {\n${record.code}\n})(input, parameters, credentials, helpers, console)`;

  let compiled: vm.Script;
  try {
    compiled = new vm.Script(scriptSource, { filename: `custom-node-${record.id}.js` });
  } catch (err) {
    throw new BeaconError({
      code: 'INVALID_CUSTOM_NODE_CODE',
      category: 'validation',
      message: `Custom node "${record.name}" has invalid JavaScript: ${
        err instanceof Error ? err.message : 'syntax error'
      }`,
      fixHint: 'Fix the syntax error in the custom node code editor and save again.',
      cause: err,
    });
  }

  const timeoutMs = Math.max(50, Math.min(30_000, record.timeoutMs || 2000));

  const exampleParameters: Record<string, unknown> = {};
  for (const param of record.parameters) {
    if (param.defaultValue !== undefined) {
      exampleParameters[param.name] = param.defaultValue;
    }
  }

  return defineNode({
    id: record.id,
    name: record.name,
    version: '1.0.0',
    category: record.category,
    icon: record.icon,
    description: record.description || 'User-defined custom JavaScript node.',
    inputs: record.inputs,
    outputs: record.outputs,
    parameters: record.parameters,
    credentials: record.credentialTypes.map((type) => ({ type, required: false })),
    custom: true,
    examples: [
      {
        name: `${record.name} example`,
        description: 'Auto-generated example for this custom node.',
        workflow: {
          nodes: [
            {
              id: `${record.id}-1`,
              type: record.id,
              name: record.name,
              position: { x: 260, y: 120 },
              parameters: exampleParameters,
            },
          ],
          edges: [],
        },
      },
    ],
    async execute(context: NodeExecutionContext) {
      context.reportProgress(10, `Running custom node ${record.name}`);

      const sandboxConsole = {
        log: (...args: unknown[]) => context.logger.info('custom-node log', { args }),
        info: (...args: unknown[]) => context.logger.info('custom-node info', { args }),
        warn: (...args: unknown[]) => context.logger.warn('custom-node warn', { args }),
        error: (...args: unknown[]) => context.logger.error('custom-node error', { args }),
      };

      const helpers = {
        interpolate: (template: string, scope?: Record<string, unknown>): string =>
          interpolateTemplate(template, scope ?? { input: context.input }),
        sleep: (ms: number): Promise<void> =>
          new Promise((resolve, reject) => {
            const bounded = Math.max(0, Math.min(10_000, Number(ms) || 0));
            const timer = setTimeout(() => {
              context.signal.removeEventListener('abort', onAbort);
              resolve();
            }, bounded);
            const onAbort = () => {
              clearTimeout(timer);
              reject(
                new BeaconError({
                  code: 'CUSTOM_NODE_CANCELLED',
                  category: 'cancelled',
                  message: 'Custom node sleep was cancelled.',
                  fixHint: 'Re-run the workflow when ready.',
                }),
              );
            };
            context.signal.addEventListener('abort', onAbort, { once: true });
          }),
        fetch: async (
          url: string,
          init: Record<string, unknown> = {},
        ): Promise<{
          ok: boolean;
          status: number;
          headers: Record<string, string>;
          data: unknown;
        }> => {
          const parsedUrl = await assertSafeOutboundUrl(url);
          const requestInit: RequestInit = {};
          if (typeof init['method'] === 'string') requestInit.method = init['method'];
          if (init['headers'] && typeof init['headers'] === 'object') {
            requestInit.headers = init['headers'] as Record<string, string>;
          }
          if (typeof init['body'] === 'string') requestInit.body = init['body'];
          requestInit.signal = AbortSignal.any([
            context.signal,
            AbortSignal.timeout(Math.min(timeoutMs, 15_000)),
          ]);
          const res = await fetch(parsedUrl.toString(), requestInit);
          const rawText = await res.text();
          let data: unknown = rawText;
          try {
            data = rawText.trim().length > 0 ? (JSON.parse(rawText) as unknown) : null;
          } catch {
            data = rawText;
          }
          const headers: Record<string, string> = {};
          res.headers.forEach((value, key) => {
            headers[key] = value;
          });
          return { ok: res.ok, status: res.status, headers, data };
        },
      };

      const sandbox: Record<string, unknown> = {
        input: Object.freeze(structuredClone(context.input)),
        parameters: Object.freeze(structuredClone(context.parameters)),
        credentials: Object.freeze(structuredClone(context.credentials)),
        helpers,
        console: sandboxConsole,
      };

      try {
        const vmContext = vm.createContext(sandbox, {
          codeGeneration: { strings: false, wasm: false },
        });
        const resultPromise = compiled.runInContext(vmContext, {
          timeout: timeoutMs,
        }) as Promise<unknown>;
        const raw = await awaitWithBudget(
          Promise.resolve(resultPromise),
          timeoutMs,
          context.signal,
          record.name,
        );
        const normalized = normalizeOutput(record, raw);
        try {
          JSON.stringify(normalized.data);
        } catch (err) {
          throw new BeaconError({
            code: 'CUSTOM_NODE_NON_SERIALIZABLE_OUTPUT',
            category: 'validation',
            message: `Custom node "${record.name}" returned a non-JSON-serializable value.`,
            fixHint:
              'Return only plain JSON-compatible objects, arrays, strings, numbers, and booleans.',
            cause: err,
          });
        }
        context.reportProgress(100, 'Custom node completed');
        return normalized;
      } catch (err) {
        if (err instanceof BeaconError) {
          throw err;
        }
        const maybeCode =
          err && typeof err === 'object' && 'code' in err
            ? String((err as { code?: unknown }).code)
            : '';
        if (maybeCode === 'ERR_SCRIPT_EXECUTION_TIMEOUT') {
          throw new BeaconError({
            code: 'CUSTOM_NODE_TIMEOUT',
            category: 'timeout',
            message: `Custom node "${record.name}" exceeded its ${timeoutMs}ms timeout.`,
            fixHint: 'Increase timeoutMs or optimize the custom node code.',
            retryable: true,
            cause: err,
          });
        }
        const wrapped = toBeaconError(err);
        throw new BeaconError({
          code: 'CUSTOM_NODE_EXECUTION_FAILED',
          category: 'validation',
          message: `Custom node "${record.name}" failed: ${wrapped.message}`,
          fixHint: 'Check the custom node JavaScript code, parameters, and input data.',
          cause: err,
        });
      }
    },
  });
}
