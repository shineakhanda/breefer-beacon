import type { NodeCategory, NodePort, ParameterDefinition } from '@breefer/sdk';

export interface CustomNodeSpec {
  id: string;
  name: string;
  description: string;
  category: NodeCategory;
  icon: string;
  inputs: NodePort[];
  outputs: NodePort[];
  parameters: ParameterDefinition[];
  credentialTypes: string[];
  code: string;
  timeoutMs: number;
}

export interface CustomNodeRecord extends CustomNodeSpec {
  createdAt: string;
  updatedAt: string;
}
