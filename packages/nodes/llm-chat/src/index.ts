import { BeaconError, interpolateTemplate, type TokenUsage } from '@breefer/core';
import { defineNode, type LLMMessage, type NodeDefinition } from '@breefer/sdk';

function computeCostUsd(usage: TokenUsage, inputPer1M: number, outputPer1M: number): number {
  const cost =
    (usage.inputTokens / 1_000_000) * inputPer1M + (usage.outputTokens / 1_000_000) * outputPer1M;
  return Number(cost.toFixed(8));
}

export const llmChatNode: NodeDefinition = defineNode({
  id: 'breefer.llmChat',
  name: 'LLM Chat',
  version: '1.0.0',
  category: 'LLM',
  icon: 'cpu',
  description: 'Generates or streams a completion from a configured LLM provider.',
  inputs: [
    {
      name: 'main',
      type: 'json',
      description: 'Upstream data available to {{input.*}} prompt templates.',
    },
  ],
  outputs: [
    {
      name: 'main',
      type: 'json',
      description: 'Generated text, token usage, and computed USD cost.',
    },
  ],
  parameters: [
    {
      name: 'provider',
      label: 'Provider',
      type: 'select',
      required: true,
      defaultValue: 'gemini',
      options: [
        { label: 'Google Gemini', value: 'gemini' },
        { label: 'Anthropic Claude', value: 'claude' },
        { label: 'DeepSeek', value: 'deepseek' },
        { label: 'OpenRouter', value: 'openrouter' },
        { label: 'OpenAI-Compatible (Ollama / vLLM / OpenAI)', value: 'openai_compatible' },
      ],
    },
    {
      name: 'model',
      label: 'Model',
      type: 'model',
      required: true,
      defaultValue: 'gemini-2.5-flash',
      ui: {
        providerField: 'provider',
        helpText: 'Models blocked by workspace policy are disabled.',
      },
    },
    {
      name: 'customModel',
      label: 'Custom Model Override (optional)',
      type: 'string',
      required: false,
      defaultValue: '',
      ui: {
        placeholder: 'e.g. llama3.2:latest or mistralai/mistral-nemo',
        helpText: 'Overrides the dropdown model ID. Still checked against workspace policy.',
      },
    },
    {
      name: 'systemPrompt',
      label: 'System Prompt',
      type: 'textarea',
      required: false,
      defaultValue: 'You are a concise, accurate technical assistant.',
      ui: {
        rows: 2,
        supportsTemplates: true,
      },
    },
    {
      name: 'userPrompt',
      label: 'User Prompt',
      type: 'textarea',
      required: true,
      defaultValue: 'Analyze this payload and summarize the key points: {{input}}',
      ui: {
        rows: 4,
        supportsTemplates: true,
        placeholder: 'Write your prompt. Use {{input.field}} to reference upstream JSON.',
      },
    },
    {
      name: 'temperature',
      label: 'Temperature',
      type: 'number',
      required: false,
      defaultValue: 0.2,
      validation: { min: 0, max: 2 },
    },
    {
      name: 'maxTokens',
      label: 'Max Output Tokens',
      type: 'number',
      required: false,
      defaultValue: 1024,
      validation: { min: 1, max: 65536 },
    },
    {
      name: 'stream',
      label: 'Stream Tokens',
      type: 'boolean',
      required: false,
      defaultValue: true,
    },
    {
      name: 'jsonMode',
      label: 'JSON Output Mode',
      type: 'boolean',
      required: false,
      defaultValue: false,
    },
  ],
  credentials: [
    { type: 'gemini_api_key', required: false, description: 'Google Gemini API key.' },
    { type: 'anthropic_api_key', required: false, description: 'Anthropic Claude API key.' },
    { type: 'deepseek_api_key', required: false, description: 'DeepSeek API key.' },
    { type: 'openrouter_api_key', required: false, description: 'OpenRouter API key.' },
    {
      type: 'openai_compatible_api',
      required: false,
      description: 'OpenAI-compatible endpoint URL and optional API key.',
    },
  ],
  examples: [
    {
      name: 'Summarize Trigger Payload',
      description: 'Streams a Gemini 2.5 Flash summary of incoming data.',
      workflow: {
        nodes: [
          {
            id: 'llm-1',
            type: 'breefer.llmChat',
            name: 'LLM Chat',
            position: { x: 340, y: 140 },
            parameters: {
              provider: 'gemini',
              model: 'gemini-2.5-flash',
              userPrompt: 'Summarize: {{input.topic}}',
              stream: true,
            },
          },
        ],
        edges: [],
      },
    },
  ],
  async execute(context) {
    const rawProvider = context.parameters['provider'];
    const providerId = typeof rawProvider === 'string' ? rawProvider : 'gemini';
    const rawCustomModel = context.parameters['customModel'];
    const customModelId = typeof rawCustomModel === 'string' ? rawCustomModel.trim() : '';
    const rawModel = context.parameters['model'];
    const modelId = customModelId || (typeof rawModel === 'string' ? rawModel : '');

    await context.assertModelAllowed(providerId, modelId);

    const provider = context.getProvider(providerId);
    const modelInfo = provider.models.find((m) => m.id === modelId);

    const rawSys = context.parameters['systemPrompt'];
    const systemPromptRaw = (typeof rawSys === 'string' ? rawSys : '').trim();
    const rawUser = context.parameters['userPrompt'];
    const userPromptRaw = (typeof rawUser === 'string' ? rawUser : '').trim();

    const scope = { input: context.input };
    const messages: LLMMessage[] = [];
    if (systemPromptRaw.length > 0) {
      messages.push({
        role: 'system',
        content: interpolateTemplate(systemPromptRaw, scope),
      });
    }
    messages.push({
      role: 'user',
      content: interpolateTemplate(userPromptRaw, scope),
    });

    const temperature = Number(context.parameters['temperature'] ?? 0.2);
    const maxTokens = Number(context.parameters['maxTokens'] ?? 1024);
    const shouldStream = Boolean(context.parameters['stream']);
    const jsonMode = Boolean(context.parameters['jsonMode']);

    if (jsonMode && modelInfo && !modelInfo.capabilities.jsonMode) {
      throw new BeaconError({
        code: 'CAPABILITY_NOT_SUPPORTED',
        category: 'validation',
        message: `Model "${modelId}" does not support JSON output mode.`,
        fixHint: 'Disable JSON Output Mode or select a model that supports it.',
      });
    }

    const req = {
      model: modelId,
      messages,
      temperature,
      maxTokens,
      jsonMode,
      credentials: context.credentials,
      signal: context.signal,
    };

    context.reportProgress(10, `Calling ${providerId}/${modelId}`);

    if (shouldStream) {
      let fullText = '';
      let usage: TokenUsage = { inputTokens: 0, outputTokens: 0, totalTokens: 0 };
      let finishReason = 'stop';

      for await (const chunk of provider.stream(req)) {
        if (chunk.delta) {
          fullText += chunk.delta;
          context.emitStreamChunk(chunk.delta, chunk.done);
        } else if (chunk.done) {
          context.emitStreamChunk('', true);
        }
        if (chunk.usage) {
          usage = chunk.usage;
        }
        if (chunk.finishReason) {
          finishReason = chunk.finishReason;
        }
      }

      const costUsd = modelInfo
        ? computeCostUsd(
            usage,
            modelInfo.inputCostPer1MTokensUsd,
            modelInfo.outputCostPer1MTokensUsd,
          )
        : 0;
      context.recordTokenUsage(usage, costUsd);
      context.reportProgress(100, 'Stream complete');

      return {
        port: 'main',
        data: {
          text: fullText,
          provider: providerId,
          model: modelId,
          finishReason,
          usage,
          costUsd,
        },
      };
    }

    const res = await provider.generate(req);
    const costUsd = modelInfo
      ? computeCostUsd(
          res.usage,
          modelInfo.inputCostPer1MTokensUsd,
          modelInfo.outputCostPer1MTokensUsd,
        )
      : 0;
    context.recordTokenUsage(res.usage, costUsd);
    context.reportProgress(100, 'Generation complete');

    return {
      port: 'main',
      data: {
        text: res.text,
        provider: providerId,
        model: res.model,
        finishReason: res.finishReason,
        usage: res.usage,
        costUsd,
        latencyMs: res.latencyMs,
      },
    };
  },
});

export default llmChatNode;
