import {
  aggregateItemsNode,
  dedupeItemsNode,
  editFieldsNode,
  filterItemsNode,
  joinItemsNode,
  sortItemsNode,
  splitOutNode,
} from '@breefer/node-array-tools';
import { codeEvalNode } from '@breefer/node-code-eval';
import { conditionIfNode } from '@breefer/node-condition-if';
import { dataStoreNode } from '@breefer/node-data-store';
import { delayWaitNode } from '@breefer/node-delay-wait';
import { fileReadNode, fileWriteNode } from '@breefer/node-file-tools';
import { createHttpRequestNode } from '@breefer/node-http-request';
import { jsonTransformNode, parseJsonNode } from '@breefer/node-json-transform';
import { llmChatNode } from '@breefer/node-llm-chat';
import { loopForEachNode } from '@breefer/node-loop-foreach';
import { manualTriggerNode } from '@breefer/node-manual-trigger';
import { mergeCombineNode } from '@breefer/node-merge-combine';
import {
  discordWebhookNode,
  discordWebhookCredentialType,
  ntfyPublishNode,
  slackMessageNode,
  slackWebhookCredentialType,
  telegramBotCredentialType,
  telegramSendNode,
} from '@breefer/node-notifications';
import { scheduleTriggerNode } from '@breefer/node-schedule-trigger';
import { switchRouterNode } from '@breefer/node-switch-router';
import {
  composeTextNode,
  csvNode,
  dateTimeNode,
  hashNode,
  regexExtractNode,
  urlToolsNode,
} from '@breefer/node-text-tools';
import { webhookTriggerNode } from '@breefer/node-webhook-trigger';
import { claudeCredentialType, createClaudeProvider } from '@breefer/provider-claude';
import { createDeepSeekProvider, deepseekCredentialType } from '@breefer/provider-deepseek';
import { createGeminiProvider, geminiCredentialType } from '@breefer/provider-gemini';
import {
  createOpenAICompatibleProvider,
  openaiCompatibleCredentialType,
} from '@breefer/provider-openai-compatible';
import { createOpenRouterProvider, openrouterCredentialType } from '@breefer/provider-openrouter';
import {
  CredentialRegistry,
  NodeRegistry,
  ProviderRegistry,
  type LLMProviderAdapter,
} from '@breefer/sdk';
import { httpBearerCredentialType } from './credentials/http-bearer.js';

export interface Registries {
  nodeRegistry: NodeRegistry;
  providerRegistry: ProviderRegistry;
  credentialRegistry: CredentialRegistry;
}

export function createDefaultRegistries(overrides?: {
  geminiProvider?: LLMProviderAdapter;
  httpFetchImpl?: typeof fetch;
}): Registries {
  const nodeRegistry = new NodeRegistry();
  nodeRegistry.register(manualTriggerNode);
  nodeRegistry.register(webhookTriggerNode);
  nodeRegistry.register(scheduleTriggerNode);
  nodeRegistry.register(
    createHttpRequestNode(overrides?.httpFetchImpl ? { fetchImpl: overrides.httpFetchImpl } : {}),
  );
  nodeRegistry.register(llmChatNode);
  nodeRegistry.register(conditionIfNode);
  nodeRegistry.register(switchRouterNode);
  nodeRegistry.register(loopForEachNode);
  nodeRegistry.register(mergeCombineNode);
  nodeRegistry.register(jsonTransformNode);
  nodeRegistry.register(parseJsonNode);
  nodeRegistry.register(delayWaitNode);
  nodeRegistry.register(codeEvalNode);
  nodeRegistry.register(editFieldsNode);
  nodeRegistry.register(filterItemsNode);
  nodeRegistry.register(dedupeItemsNode);
  nodeRegistry.register(sortItemsNode);
  nodeRegistry.register(aggregateItemsNode);
  nodeRegistry.register(joinItemsNode);
  nodeRegistry.register(splitOutNode);
  nodeRegistry.register(dateTimeNode);
  nodeRegistry.register(hashNode);
  nodeRegistry.register(regexExtractNode);
  nodeRegistry.register(csvNode);
  nodeRegistry.register(composeTextNode);
  nodeRegistry.register(urlToolsNode);
  nodeRegistry.register(slackMessageNode);
  nodeRegistry.register(discordWebhookNode);
  nodeRegistry.register(telegramSendNode);
  nodeRegistry.register(ntfyPublishNode);
  nodeRegistry.register(fileReadNode);
  nodeRegistry.register(fileWriteNode);
  nodeRegistry.register(dataStoreNode);

  const providerRegistry = new ProviderRegistry();
  providerRegistry.register(overrides?.geminiProvider ?? createGeminiProvider());
  providerRegistry.register(createClaudeProvider());
  providerRegistry.register(createDeepSeekProvider());
  providerRegistry.register(createOpenRouterProvider());
  providerRegistry.register(createOpenAICompatibleProvider());

  const credentialRegistry = new CredentialRegistry();
  credentialRegistry.register(geminiCredentialType);
  credentialRegistry.register(claudeCredentialType);
  credentialRegistry.register(deepseekCredentialType);
  credentialRegistry.register(openrouterCredentialType);
  credentialRegistry.register(openaiCompatibleCredentialType);
  credentialRegistry.register(httpBearerCredentialType);
  credentialRegistry.register(slackWebhookCredentialType);
  credentialRegistry.register(discordWebhookCredentialType);
  credentialRegistry.register(telegramBotCredentialType);

  return { nodeRegistry, providerRegistry, credentialRegistry };
}
