import { BeaconError } from '@breefer/core';
import type { CredentialTypeDefinition, LLMProviderAdapter, NodeDefinition } from './contracts.js';

export class NodeRegistry {
  private readonly nodes = new Map<string, NodeDefinition>();

  public register(node: NodeDefinition): void {
    if (this.nodes.has(node.id)) {
      throw new BeaconError({
        code: 'DUPLICATE_NODE_ID',
        category: 'validation',
        message: `Node "${node.id}" is already registered.`,
        fixHint: 'Ensure each node package defines a unique namespaced ID.',
      });
    }
    this.nodes.set(node.id, node);
  }

  public replace(node: NodeDefinition): void {
    this.nodes.set(node.id, node);
  }

  public unregister(id: string): boolean {
    return this.nodes.delete(id);
  }

  public get(id: string): NodeDefinition {
    const node = this.nodes.get(id);
    if (!node) {
      throw new BeaconError({
        code: 'NODE_NOT_FOUND',
        category: 'not_found',
        message: `Node type "${id}" is not registered.`,
        fixHint: 'Verify that the node package is registered in the server node registry.',
        details: { nodeType: id },
      });
    }
    return node;
  }

  public has(id: string): boolean {
    return this.nodes.has(id);
  }

  public list(): NodeDefinition[] {
    return Array.from(this.nodes.values());
  }
}

export class ProviderRegistry {
  private readonly providers = new Map<string, LLMProviderAdapter>();

  public register(provider: LLMProviderAdapter): void {
    if (this.providers.has(provider.id)) {
      throw new BeaconError({
        code: 'DUPLICATE_PROVIDER_ID',
        category: 'validation',
        message: `Provider "${provider.id}" is already registered.`,
        fixHint: 'Use a unique provider ID per adapter.',
      });
    }
    this.providers.set(provider.id, provider);
  }

  public get(id: string): LLMProviderAdapter {
    const provider = this.providers.get(id);
    if (!provider) {
      throw new BeaconError({
        code: 'PROVIDER_NOT_FOUND',
        category: 'not_found',
        message: `LLM provider "${id}" is not registered.`,
        fixHint: 'Enable or register the provider adapter in your Breefer Beacon configuration.',
        details: { providerId: id },
      });
    }
    return provider;
  }

  public list(): LLMProviderAdapter[] {
    return Array.from(this.providers.values());
  }
}

export class CredentialRegistry {
  private readonly types = new Map<string, CredentialTypeDefinition>();

  public register(definition: CredentialTypeDefinition): void {
    this.types.set(definition.type, definition);
  }

  public get(type: string): CredentialTypeDefinition {
    const def = this.types.get(type);
    if (!def) {
      throw new BeaconError({
        code: 'CREDENTIAL_TYPE_NOT_FOUND',
        category: 'not_found',
        message: `Credential type "${type}" is not registered.`,
        fixHint: 'Verify the credential type name matches a registered provider or node.',
      });
    }
    return def;
  }

  public list(): CredentialTypeDefinition[] {
    return Array.from(this.types.values());
  }
}
