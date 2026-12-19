import { BeaconError, interpolateTemplate } from '@breefer/core';
import { defineNode, type NodeDefinition } from '@breefer/sdk';
import { assertSafeOutboundUrl, type SsrfPolicyOptions } from './ssrf.js';

export { assertSafeOutboundUrl } from './ssrf.js';
export type { SsrfPolicyOptions } from './ssrf.js';

export interface HttpRequestNodeOptions {
  fetchImpl?: typeof fetch;
  ssrfOptions?: SsrfPolicyOptions;
}

export function createHttpRequestNode(options: HttpRequestNodeOptions = {}): NodeDefinition {
  const fetchFn = options.fetchImpl ?? fetch;

  return defineNode({
    id: 'breefer.httpRequest',
    name: 'HTTP Request',
    version: '1.0.0',
    category: 'HTTP/API',
    icon: 'globe',
    description: 'Sends an outbound HTTP/HTTPS request with SSRF protection.',
    inputs: [
      {
        name: 'main',
        type: 'json',
        description: 'Input data available to {{input.*}} URL and body templates.',
      },
    ],
    outputs: [
      {
        name: 'main',
        type: 'json',
        description: 'HTTP response status, headers, and parsed body.',
      },
    ],
    parameters: [
      {
        name: 'method',
        label: 'HTTP Method',
        type: 'select',
        required: true,
        defaultValue: 'GET',
        options: [
          { label: 'GET', value: 'GET' },
          { label: 'POST', value: 'POST' },
          { label: 'PUT', value: 'PUT' },
          { label: 'PATCH', value: 'PATCH' },
          { label: 'DELETE', value: 'DELETE' },
        ],
      },
      {
        name: 'url',
        label: 'URL',
        type: 'string',
        required: true,
        ui: {
          placeholder: 'https://api.example.com/v1/items',
          supportsTemplates: true,
        },
      },
      {
        name: 'headers',
        label: 'Headers (JSON)',
        type: 'json',
        required: false,
        defaultValue: {},
        ui: { rows: 3 },
      },
      {
        name: 'body',
        label: 'Body (JSON)',
        type: 'json',
        required: false,
        ui: { rows: 4 },
      },
      {
        name: 'timeoutMs',
        label: 'Timeout (ms)',
        type: 'number',
        required: false,
        defaultValue: 15_000,
        validation: { min: 100, max: 120_000 },
      },
    ],
    credentials: [
      {
        type: 'http_bearer',
        required: false,
        description: 'Optional Bearer token injected into the Authorization header.',
      },
    ],
    examples: [
      {
        name: 'GET Public JSON API',
        description: 'Fetches metadata from a public REST API.',
        workflow: {
          nodes: [
            {
              id: 'http-1',
              type: 'breefer.httpRequest',
              name: 'HTTP Request',
              position: { x: 320, y: 140 },
              parameters: {
                method: 'GET',
                url: 'https://api.github.com/repos/nodejs/node',
                timeoutMs: 10000,
              },
            },
          ],
          edges: [],
        },
      },
    ],
    async execute(context) {
      const rawMethod = context.parameters['method'];
      const method = (typeof rawMethod === 'string' ? rawMethod : 'GET').toUpperCase();
      const rawUrlParam = context.parameters['url'];
      const rawUrl = typeof rawUrlParam === 'string' ? rawUrlParam : '';
      const interpolatedUrl = interpolateTemplate(rawUrl, { input: context.input });
      const parsedUrl = await assertSafeOutboundUrl(interpolatedUrl, options.ssrfOptions);

      const rawHeaders = context.parameters['headers'];
      const headers: Record<string, string> = {};
      if (rawHeaders && typeof rawHeaders === 'object' && !Array.isArray(rawHeaders)) {
        for (const [k, v] of Object.entries(rawHeaders as Record<string, unknown>)) {
          const headerVal =
            typeof v === 'string'
              ? v
              : typeof v === 'number' || typeof v === 'boolean'
                ? String(v)
                : '';
          headers[k] = interpolateTemplate(headerVal, { input: context.input });
        }
      }

      if (context.credentials['token'] && !headers['authorization'] && !headers['Authorization']) {
        headers['Authorization'] = `Bearer ${context.credentials['token']}`;
      }

      const timeoutMs = Number(context.parameters['timeoutMs'] ?? 15_000);
      const timeoutSignal = AbortSignal.timeout(timeoutMs);
      const combinedSignal = AbortSignal.any([context.signal, timeoutSignal]);

      let requestBody: string | undefined;
      const bodyParam = context.parameters['body'];
      if (
        bodyParam !== undefined &&
        bodyParam !== null &&
        method !== 'GET' &&
        method !== 'DELETE'
      ) {
        if (!headers['content-type'] && !headers['Content-Type']) {
          headers['Content-Type'] = 'application/json';
        }
        requestBody = JSON.stringify(bodyParam);
      }

      context.reportProgress(25, `Requesting ${method} ${parsedUrl.origin}${parsedUrl.pathname}`);

      let response: Response;
      try {
        response = await fetchFn(parsedUrl.toString(), {
          method,
          headers,
          ...(requestBody !== undefined ? { body: requestBody } : {}),
          signal: combinedSignal,
        });
      } catch (err) {
        if (context.signal.aborted) {
          throw new BeaconError({
            code: 'HTTP_REQUEST_CANCELLED',
            category: 'cancelled',
            message: 'HTTP request was cancelled.',
            fixHint: 'Re-run the workflow if cancellation was unintentional.',
            cause: err,
          });
        }
        throw new BeaconError({
          code: 'HTTP_NETWORK_ERROR',
          category: 'network',
          message: `HTTP request to "${parsedUrl.origin}" failed: ${err instanceof Error ? err.message : 'network error'}`,
          fixHint: 'Verify the endpoint is reachable and increase timeoutMs if needed.',
          retryable: true,
          cause: err,
        });
      }

      const contentType = response.headers.get('content-type') ?? '';
      const rawText = await response.text();
      let parsedData: unknown = rawText;
      if (contentType.includes('application/json') && rawText.trim().length > 0) {
        try {
          parsedData = JSON.parse(rawText) as unknown;
        } catch {
          parsedData = rawText;
        }
      }

      if (!response.ok) {
        const retryable = response.status === 429 || response.status >= 500;
        const category =
          response.status === 401 || response.status === 403
            ? 'auth'
            : response.status === 429
              ? 'rate_limit'
              : retryable
                ? 'network'
                : 'validation';

        throw new BeaconError({
          code: `HTTP_${response.status}`,
          category,
          message: `HTTP ${method} ${parsedUrl.toString()} returned status ${response.status}.`,
          fixHint:
            response.status === 401 || response.status === 403
              ? 'Check your HTTP Bearer credential or API authorization headers.'
              : 'Inspect the target API response and parameters.',
          retryable,
          details: { status: response.status, body: parsedData },
        });
      }

      context.reportProgress(100, `Completed HTTP ${response.status}`);

      const responseHeaders: Record<string, string> = {};
      response.headers.forEach((val, key) => {
        responseHeaders[key] = val;
      });

      return {
        port: 'main',
        data: {
          status: response.status,
          headers: responseHeaders,
          data: parsedData,
        },
      };
    },
  });
}

export const httpRequestNode = createHttpRequestNode();
export default httpRequestNode;
