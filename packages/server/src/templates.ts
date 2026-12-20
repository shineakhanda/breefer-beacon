import type { WorkflowEdge, WorkflowNode } from '@breefer/core';

export interface WorkflowTemplate {
  id: string;
  name: string;
  description: string;
  category: string;
  icon: string;
  tags: string[];
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
}

function node(
  id: string,
  type: string,
  name: string,
  x: number,
  y: number,
  parameters: Record<string, unknown>,
): WorkflowNode {
  return { id, type, name, position: { x, y }, parameters };
}

function edge(
  id: string,
  sourceNodeId: string,
  sourcePort: string,
  targetNodeId: string,
): WorkflowEdge {
  return { id, sourceNodeId, sourcePort, targetNodeId, targetPort: 'main' };
}

export const WORKFLOW_TEMPLATES: readonly WorkflowTemplate[] = [
  {
    id: 'ai-daily-digest',
    name: 'AI Daily Digest',
    description:
      'Runs on a schedule, fetches top stories from an API, summarizes them with an LLM, and emits a clean digest object.',
    category: 'AI',
    icon: 'sparkles',
    tags: ['AI', 'Schedule', 'Digest'],
    nodes: [
      node('digest-trigger', 'breefer.scheduleTrigger', 'Every Hour', 80, 140, {
        intervalSeconds: 3600,
        runOnStart: false,
      }),
      node('digest-fetch', 'breefer.httpRequest', 'Fetch Top Stories', 360, 140, {
        method: 'GET',
        url: 'https://hn.algolia.com/api/v1/search?tags=front_page',
        headers: {},
        timeoutMs: 15000,
      }),
      node('digest-summarize', 'breefer.llmChat', 'Summarize With Gemini', 640, 140, {
        provider: 'gemini',
        model: 'gemini-2.5-flash',
        systemPrompt: 'You are a concise news editor. Write five crisp bullet points.',
        userPrompt: 'Summarize the top stories from this JSON payload:\n{{input.data}}',
        temperature: 0.2,
        maxTokens: 1200,
        stream: false,
        jsonMode: false,
      }),
      node('digest-format', 'breefer.jsonTransform', 'Format Digest', 920, 140, {
        template: {
          heading: 'Daily AI Digest',
          summary: '{{input.text}}',
          provider: '{{input.provider}}',
          model: '{{input.model}}',
        },
      }),
    ],
    edges: [
      edge('digest-e1', 'digest-trigger', 'main', 'digest-fetch'),
      edge('digest-e2', 'digest-fetch', 'main', 'digest-summarize'),
      edge('digest-e3', 'digest-summarize', 'main', 'digest-format'),
    ],
  },
  {
    id: 'webhook-ai-router',
    name: 'Webhook AI Router',
    description:
      'Receives a webhook, classifies the message with an LLM, and routes urgent items to an alert endpoint while archiving the rest.',
    category: 'AI',
    icon: 'git-branch',
    tags: ['Webhook', 'AI', 'Routing'],
    nodes: [
      node('router-trigger', 'breefer.webhookTrigger', 'Inbound Webhook', 80, 160, {
        httpMethod: 'POST',
      }),
      node('router-classify', 'breefer.llmChat', 'Classify Message', 360, 160, {
        provider: 'gemini',
        model: 'gemini-2.5-flash',
        systemPrompt:
          'Classify incoming support messages. Reply with a short label: high if urgent, otherwise normal. Include a one-line reason.',
        userPrompt: 'Message: {{input.body.message}}',
        temperature: 0.1,
        maxTokens: 200,
        stream: false,
        jsonMode: false,
      }),
      node('router-if', 'breefer.ifCondition', 'Urgent?', 640, 160, {
        leftValue: '{{input.text}}',
        operator: 'contains',
        rightValue: 'high',
      }),
      node('router-alert', 'breefer.httpRequest', 'Send Alert', 920, 60, {
        method: 'POST',
        url: 'https://example.com/alerts',
        headers: { 'content-type': 'application/json' },
        body: { text: '{{input.text}}', source: 'breefer-beacon' },
        timeoutMs: 10000,
      }),
      node('router-archive', 'breefer.jsonTransform', 'Archive Normal', 920, 260, {
        template: {
          routedTo: 'archive',
          classification: '{{input.text}}',
        },
      }),
    ],
    edges: [
      edge('router-e1', 'router-trigger', 'main', 'router-classify'),
      edge('router-e2', 'router-classify', 'main', 'router-if'),
      edge('router-e3', 'router-if', 'true', 'router-alert'),
      edge('router-e4', 'router-if', 'false', 'router-archive'),
    ],
  },
  {
    id: 'github-issue-triage',
    name: 'GitHub Issue Triage',
    description:
      'Listens for GitHub issue webhooks, summarizes new issues with an LLM, and posts a triage note to a notification endpoint.',
    category: 'Automation',
    icon: 'shield',
    tags: ['Webhook', 'GitHub', 'AI'],
    nodes: [
      node('gh-trigger', 'breefer.webhookTrigger', 'GitHub Webhook', 80, 140, {
        httpMethod: 'POST',
      }),
      node('gh-check', 'breefer.ifCondition', 'Issue Opened?', 360, 140, {
        leftValue: '{{input.body.action}}',
        operator: 'equals',
        rightValue: 'opened',
      }),
      node('gh-summarize', 'breefer.llmChat', 'Summarize Issue', 640, 60, {
        provider: 'gemini',
        model: 'gemini-2.5-flash',
        systemPrompt:
          'You summarize GitHub issues into two sentences with a suggested priority label.',
        userPrompt: 'Issue title: {{input.body.issue.title}}\nBody: {{input.body.issue.body}}',
        temperature: 0.2,
        maxTokens: 400,
        stream: false,
        jsonMode: false,
      }),
      node('gh-notify', 'breefer.httpRequest', 'Post Triage Note', 920, 60, {
        method: 'POST',
        url: 'https://example.com/integrations/slack',
        headers: { 'content-type': 'application/json' },
        body: { text: 'New issue triage: {{input.text}}' },
        timeoutMs: 10000,
      }),
      node('gh-ignore', 'breefer.jsonTransform', 'Ignore Other Events', 640, 260, {
        template: { ignored: true, action: '{{input.body.action}}' },
      }),
    ],
    edges: [
      edge('gh-e1', 'gh-trigger', 'main', 'gh-check'),
      edge('gh-e2', 'gh-check', 'true', 'gh-summarize'),
      edge('gh-e3', 'gh-summarize', 'main', 'gh-notify'),
      edge('gh-e4', 'gh-check', 'false', 'gh-ignore'),
    ],
  },
  {
    id: 'api-health-monitor',
    name: 'API Health Monitor',
    description:
      'Polls an endpoint on a schedule, branches on the HTTP status code, and alerts when a check fails.',
    category: 'Monitoring',
    icon: 'activity',
    tags: ['Schedule', 'Monitoring', 'Alerts'],
    nodes: [
      node('health-trigger', 'breefer.scheduleTrigger', 'Every 5 Minutes', 80, 140, {
        intervalSeconds: 300,
        runOnStart: false,
      }),
      node('health-probe', 'breefer.httpRequest', 'Probe Endpoint', 360, 140, {
        method: 'GET',
        url: 'https://status.example.com/api/health',
        headers: {},
        timeoutMs: 10000,
      }),
      node('health-check', 'breefer.ifCondition', 'Status 200?', 640, 140, {
        leftValue: '{{input.status}}',
        operator: 'equals',
        rightValue: '200',
      }),
      node('health-ok', 'breefer.jsonTransform', 'Record Healthy', 920, 60, {
        template: {
          healthy: true,
          status: '{{input.status}}',
          checkedAt: '{{input.headers.date}}',
        },
      }),
      node('health-alert', 'breefer.httpRequest', 'Send Failure Alert', 920, 260, {
        method: 'POST',
        url: 'https://example.com/alerts',
        headers: { 'content-type': 'application/json' },
        body: { alert: 'API health check failed', status: '{{input.status}}' },
        timeoutMs: 10000,
      }),
    ],
    edges: [
      edge('health-e1', 'health-trigger', 'main', 'health-probe'),
      edge('health-e2', 'health-probe', 'main', 'health-check'),
      edge('health-e3', 'health-check', 'true', 'health-ok'),
      edge('health-e4', 'health-check', 'false', 'health-alert'),
    ],
  },
  {
    id: 'contact-form-responder',
    name: 'Contact Form Auto-Responder',
    description:
      'Takes a contact form webhook, drafts a personalized reply with an LLM, and delivers it to your email integration endpoint.',
    category: 'AI',
    icon: 'mail',
    tags: ['Webhook', 'AI', 'Email'],
    nodes: [
      node('form-trigger', 'breefer.webhookTrigger', 'Contact Form Webhook', 80, 140, {
        httpMethod: 'POST',
      }),
      node('form-draft', 'breefer.llmChat', 'Draft Reply', 360, 140, {
        provider: 'gemini',
        model: 'gemini-2.5-flash',
        systemPrompt: 'You are a friendly support agent. Write a concise reply email.',
        userPrompt:
          'Name: {{input.body.name}}\nEmail: {{input.body.email}}\nMessage: {{input.body.message}}',
        temperature: 0.4,
        maxTokens: 500,
        stream: false,
        jsonMode: false,
      }),
      node('form-send', 'breefer.httpRequest', 'Send Reply', 640, 140, {
        method: 'POST',
        url: 'https://example.com/integrations/email',
        headers: { 'content-type': 'application/json' },
        body: { reply: '{{input.text}}' },
        timeoutMs: 10000,
      }),
    ],
    edges: [
      edge('form-e1', 'form-trigger', 'main', 'form-draft'),
      edge('form-e2', 'form-draft', 'main', 'form-send'),
    ],
  },
  {
    id: 'data-cleanup-pipeline',
    name: 'Data Cleanup Pipeline',
    description:
      'Normalizes a list of records with custom JavaScript, formats each item in a loop, and produces a compact report.',
    category: 'Data',
    icon: 'database',
    tags: ['Data', 'Custom Code', 'Loop'],
    nodes: [
      node('data-trigger', 'breefer.manualTrigger', 'Sample Records', 80, 140, {
        defaultPayload: {
          items: [
            { name: ' Alice ', score: ' 10 ' },
            { name: ' Bob ', score: ' 7.5 ' },
          ],
        },
      }),
      node('data-clean', 'breefer.codeEval', 'Normalize Records', 360, 140, {
        code: "const items = Array.isArray(input.items) ? input.items : [];\nreturn { items: items.map((item) => ({ name: String(item.name || '').trim(), score: Number(item.score) || 0 })) };",
        timeoutMs: 1000,
      }),
      node('data-loop', 'breefer.loopForEach', 'Format Each Item', 640, 140, {
        itemsPath: 'items',
        itemTemplate: '{{item.name}} scored {{item.score}}',
        maxIterations: 100,
      }),
      node('data-report', 'breefer.jsonTransform', 'Build Report', 920, 140, {
        template: {
          count: '{{input.count}}',
          lines: '{{input.results}}',
        },
      }),
    ],
    edges: [
      edge('data-e1', 'data-trigger', 'main', 'data-clean'),
      edge('data-e2', 'data-clean', 'main', 'data-loop'),
      edge('data-e3', 'data-loop', 'main', 'data-report'),
    ],
  },
  {
    id: 'csv-team-scorecard',
    name: 'CSV Team Scorecard',
    description:
      'Parses inline CSV, filters passing scores, sorts descending, aggregates by team, and builds a clean report.',
    category: 'Data',
    icon: 'csv',
    tags: ['CSV', 'Aggregate', 'Report'],
    nodes: [
      node('csv-trigger', 'breefer.manualTrigger', 'Sample CSV Payload', 80, 140, {
        defaultPayload: {
          csv: 'name,team,score\nAda,core,95\nGrace,core,88\nLinus,ops,72\nMargaret,ops,91\nAlan,core,84',
        },
      }),
      node('csv-parse', 'breefer.csv', 'Parse CSV', 340, 140, {
        operation: 'parse',
        inputField: 'csv',
        itemsField: 'items',
        delimiter: ',',
        hasHeader: true,
      }),
      node('csv-filter', 'breefer.filterItems', 'Keep Scores >= 80', 600, 140, {
        itemsField: 'items',
        conditions: [{ field: 'score', operator: 'gte', value: 80 }],
        matchMode: 'all',
      }),
      node('csv-sort', 'breefer.sortItems', 'Sort By Score', 860, 140, {
        itemsField: 'items',
        field: 'score',
        direction: 'desc',
        valueType: 'number',
        limit: 0,
      }),
      node('csv-agg', 'breefer.aggregateItems', 'Aggregate Teams', 1120, 140, {
        itemsField: 'items',
        groupBy: 'team',
        aggregations: [
          { operation: 'count', alias: 'count' },
          { operation: 'sum', field: 'score', alias: 'totalScore' },
          { operation: 'avg', field: 'score', alias: 'avgScore' },
        ],
        outputField: 'groups',
      }),
      node('csv-report', 'breefer.editFields', 'Build Report', 1380, 140, {
        fields: {
          reportTitle: 'Team Scorecard',
          groupCount: '{{input.groupCount}}',
          groups: '{{input.groups}}',
        },
        keepInput: false,
        removeFields: '',
      }),
    ],
    edges: [
      edge('csv-e1', 'csv-trigger', 'main', 'csv-parse'),
      edge('csv-e2', 'csv-parse', 'main', 'csv-filter'),
      edge('csv-e3', 'csv-filter', 'main', 'csv-sort'),
      edge('csv-e4', 'csv-sort', 'main', 'csv-agg'),
      edge('csv-e5', 'csv-agg', 'main', 'csv-report'),
    ],
  },
  {
    id: 'ops-alert-ntfy',
    name: 'Operator Alert → ntfy',
    description:
      'Normalizes an alert payload, checks severity with a conditional branch, publishes critical alerts to ntfy, and archives the rest.',
    category: 'Messaging',
    icon: 'bell',
    tags: ['Alerts', 'ntfy', 'Branching'],
    nodes: [
      node('ntfy-trigger', 'breefer.manualTrigger', 'Sample Alert', 80, 160, {
        defaultPayload: { message: 'CPU at 92% on vps-1', severity: 'critical' },
      }),
      node('ntfy-edit', 'breefer.editFields', 'Format Alert Text', 340, 160, {
        fields: { alertText: '[{{input.severity}}] {{input.message}}' },
        keepInput: true,
        removeFields: '',
      }),
      node('ntfy-if', 'breefer.ifCondition', 'Critical?', 600, 160, {
        leftValue: '{{input.severity}}',
        operator: 'equals',
        rightValue: 'critical',
      }),
      node('ntfy-send', 'breefer.ntfyPublish', 'Publish ntfy Alert', 880, 80, {
        serverUrl: 'https://ntfy.sh',
        topic: 'breefer-alerts',
        message: '{{input.alertText}}',
        title: 'Breefer Beacon Alert',
        priority: '5',
        tags: 'warning,computer',
        click: '',
      }),
      node('ntfy-archive', 'breefer.jsonTransform', 'Archive Non-Critical', 880, 260, {
        template: {
          archived: true,
          severity: '{{input.severity}}',
          message: '{{input.message}}',
        },
      }),
    ],
    edges: [
      edge('ntfy-e1', 'ntfy-trigger', 'main', 'ntfy-edit'),
      edge('ntfy-e2', 'ntfy-edit', 'main', 'ntfy-if'),
      edge('ntfy-e3', 'ntfy-if', 'true', 'ntfy-send'),
      edge('ntfy-e4', 'ntfy-if', 'false', 'ntfy-archive'),
    ],
  },
  {
    id: 'api-results-cleanup',
    name: 'API Results Cleanup',
    description:
      'Extracts a nested API results array, filters active records, sorts by metric, and emits a compact summary.',
    category: 'Data',
    icon: 'filter',
    tags: ['API', 'Filter', 'Sort'],
    nodes: [
      node('cleanup-trigger', 'breefer.manualTrigger', 'Sample API Response', 80, 140, {
        defaultPayload: {
          data: {
            results: [
              { id: 1, name: 'Alpha', status: 'active', metric: 42 },
              { id: 2, name: 'Beta', status: 'paused', metric: 77 },
              { id: 3, name: 'Gamma', status: 'active', metric: 91 },
              { id: 4, name: 'Delta', status: 'active', metric: 18 },
            ],
          },
        },
      }),
      node('cleanup-split', 'breefer.splitOut', 'Extract Results', 340, 140, {
        sourceField: 'data.results',
        targetField: 'items',
      }),
      node('cleanup-filter', 'breefer.filterItems', 'Only Active', 600, 140, {
        itemsField: 'items',
        conditions: [{ field: 'status', operator: 'equals', value: 'active' }],
        matchMode: 'all',
      }),
      node('cleanup-sort', 'breefer.sortItems', 'Top Metrics', 860, 140, {
        itemsField: 'items',
        field: 'metric',
        direction: 'desc',
        valueType: 'number',
        limit: 10,
      }),
      node('cleanup-output', 'breefer.editFields', 'Build Summary', 1120, 140, {
        fields: {
          totalActive: '{{input.itemCount}}',
          items: '{{input.items}}',
        },
        keepInput: false,
        removeFields: '',
      }),
    ],
    edges: [
      edge('cleanup-e1', 'cleanup-trigger', 'main', 'cleanup-split'),
      edge('cleanup-e2', 'cleanup-split', 'main', 'cleanup-filter'),
      edge('cleanup-e3', 'cleanup-filter', 'main', 'cleanup-sort'),
      edge('cleanup-e4', 'cleanup-sort', 'main', 'cleanup-output'),
    ],
  },
];

export function findTemplate(templateId: string): WorkflowTemplate | undefined {
  return WORKFLOW_TEMPLATES.find((template) => template.id === templateId);
}
