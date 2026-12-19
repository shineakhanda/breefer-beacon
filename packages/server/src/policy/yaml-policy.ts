import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import YAML from 'yaml';
import type { ModelPolicyConfig, PolicyRepository } from '@breefer/core';

export const DEFAULT_MODEL_POLICY: ModelPolicyConfig = {
  version: 1,
  defaultAction: 'allow',
  rules: [
    {
      id: 'allow-gemini-25-flash',
      effect: 'allow',
      provider: 'gemini',
      model: 'gemini-2.5-flash',
      reason: 'Approved default low-latency model',
    },
    {
      id: 'allow-gemini-25-pro',
      effect: 'allow',
      provider: 'gemini',
      model: 'gemini-2.5-pro',
      reason: 'Approved reasoning model',
    },
    {
      id: 'example-deny-legacy-preview',
      effect: 'deny',
      provider: 'gemini',
      model: 'gemini-1.0-pro',
      reason: 'Deprecated model disabled by default workspace policy',
    },
  ],
};

export class YamlPolicyRepository implements PolicyRepository {
  constructor(private readonly filePath: string) {}

  public async getPolicy(): Promise<ModelPolicyConfig> {
    if (!existsSync(this.filePath)) {
      return structuredClone(DEFAULT_MODEL_POLICY);
    }
    const content = readFileSync(this.filePath, 'utf8');
    const parsed = YAML.parse(content) as Partial<ModelPolicyConfig> | null;
    if (!parsed || !Array.isArray(parsed.rules)) {
      return structuredClone(DEFAULT_MODEL_POLICY);
    }
    return {
      version: parsed.version ?? 1,
      defaultAction: parsed.defaultAction === 'deny' ? 'deny' : 'allow',
      rules: parsed.rules,
    };
  }

  public async savePolicy(policy: ModelPolicyConfig): Promise<void> {
    mkdirSync(dirname(this.filePath), { recursive: true });
    const content = YAML.stringify(policy);
    writeFileSync(this.filePath, content, 'utf8');
  }
}
