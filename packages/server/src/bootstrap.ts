import { codeEvalNode } from '@breefer/node-code-eval';
import { conditionIfNode } from '@breefer/node-condition-if';
import { delayWaitNode } from '@breefer/node-delay-wait';
import { createHttpRequestNode } from '@breefer/node-http-request';
import { jsonTransformNode } from '@breefer/node-json-transform';
import { llmChatNode } from '@breefer/node-llm-chat';
import { loopForEachNode } from '@breefer/node-loop-foreach';
import { manualTriggerNode } from '@breefer/node-manual-trigger';
import { mergeCombineNode } from '@breefer/node-merge-combine';
import { scheduleTriggerNode } from '@breefer/node-schedule-trigger';
import { switchRouterNode } from '@breefer/node-switch-router';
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
  nodeRegistry.register(delayWaitNode);
  nodeRegistry.register(codeEvalNode);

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

  return { nodeRegistry, providerRegistry, credentialRegistry };
}
