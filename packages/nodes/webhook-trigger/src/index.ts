import { defineNode, type NodeDefinition } from '@breefer/sdk';

export const webhookTriggerNode: NodeDefinition = defineNode({
  id: 'breefer.webhookTrigger',
  name: 'Webhook Trigger',
  version: '1.0.0',
  category: 'Triggers',
  icon: 'webhook',
  description: 'Starts a workflow when POST /api/webhooks/:workflowId is called.',
  inputs: [],
  outputs: [
    {
      name: 'main',
      type: 'json',
      description: 'Emits incoming webhook method, query, headers, and body.',
    },
  ],
  parameters: [
    {
      name: 'httpMethod',
      label: 'HTTP Method',
      type: 'select',
      required: true,
      defaultValue: 'POST',
      options: [
        { label: 'POST', value: 'POST' },
        { label: 'GET', value: 'GET' },
      ],
    },
    {
      name: 'secretHeader',
      label: 'Secret Header Name',
      type: 'string',
      required: false,
      defaultValue: '',
      ui: { placeholder: 'x-webhook-secret' },
    },
    {
      name: 'expectedSecret',
      label: 'Expected Secret Value',
      type: 'string',
      required: false,
      defaultValue: '',
      ui: { helpText: 'When set, incoming requests must match this header value.' },
    },
  ],
  credentials: [],
  examples: [
    {
      name: 'Inbound JSON Webhook',
      workflow: {
        nodes: [
          {
            id: 'wh-1',
            type: 'breefer.webhookTrigger',
            name: 'Webhook Trigger',
            position: { x: 80, y: 140 },
            parameters: { httpMethod: 'POST' },
          },
        ],
        edges: [],
      },
    },
  ],
  async webhook(request, parameters) {
    const allowedMethod =
      typeof parameters['httpMethod'] === 'string'
        ? parameters['httpMethod'].toUpperCase()
        : 'POST';
    if (request.method.toUpperCase() !== allowedMethod) {
      return {
        accepted: false,
        statusCode: 405,
        payload: { error: `Expected HTTP ${allowedMethod}, received ${request.method}` },
      };
    }

    const secretHeader =
      typeof parameters['secretHeader'] === 'string'
        ? parameters['secretHeader'].trim().toLowerCase()
        : '';
    const expectedSecret =
      typeof parameters['expectedSecret'] === 'string' ? parameters['expectedSecret'].trim() : '';

    if (secretHeader && expectedSecret) {
      const provided = request.headers[secretHeader];
      if (provided !== expectedSecret) {
        return {
          accepted: false,
          statusCode: 401,
          payload: { error: `Missing or invalid webhook secret header "${secretHeader}"` },
        };
      }
    }

    return {
      accepted: true,
      statusCode: 202,
      payload: {
        method: request.method.toUpperCase(),
        query: request.query,
        body: request.body,
        receivedAt: new Date().toISOString(),
      },
    };
  },
  async execute(context) {
    context.reportProgress(100, 'Webhook payload emitted');
    return {
      port: 'main',
      data: {
        ...context.input,
        correlationId: context.correlationId,
      },
    };
  },
});

export default webhookTriggerNode;
