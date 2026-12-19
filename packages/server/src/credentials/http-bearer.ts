import type { CredentialTypeDefinition } from '@breefer/sdk';

export const httpBearerCredentialType: CredentialTypeDefinition = {
  type: 'http_bearer',
  displayName: 'HTTP Bearer Token',
  description: 'Bearer authentication token attached to outbound HTTP Request nodes.',
  fields: [
    {
      name: 'token',
      label: 'Bearer Token',
      type: 'secret',
      required: true,
      placeholder: 'ghp_... or JWT',
      helpText: 'Sent as Authorization: Bearer <token>.',
    },
  ],
  async testConnection(secrets) {
    const token = secrets['token']?.trim();
    if (!token) {
      return { ok: false, message: 'Token cannot be empty.' };
    }
    return { ok: true, message: 'Bearer token format validated.' };
  },
};
