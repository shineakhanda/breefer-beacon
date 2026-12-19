import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from 'node:crypto';
import type {
  CredentialRecord,
  CredentialRepository,
  EncryptedCredentialEnvelope,
  PaginatedResult,
  PaginationParams,
  SecretStore,
} from '@breefer/core';
import { BeaconError, maskSecretValue } from '@breefer/core';

export function resolveMasterKey(rawKey?: string): Buffer {
  const keyStr = (rawKey ?? process.env['BREEFER_MASTER_KEY'] ?? '').trim();
  if (!keyStr) {
    if (process.env['NODE_ENV'] === 'production') {
      throw new BeaconError({
        code: 'MISSING_MASTER_KEY',
        category: 'auth',
        message: 'BREEFER_MASTER_KEY is required in production to encrypt credentials.',
        fixHint: 'Set BREEFER_MASTER_KEY to a 64-character hex string (32 bytes).',
      });
    }
    // Deterministic dev-only fallback derived clearly for local onboarding
    return createHash('sha256').update('breefer-beacon-local-dev-key-do-not-use-in-prod').digest();
  }
  if (/^[0-9a-fA-F]{64}$/.test(keyStr)) {
    return Buffer.from(keyStr, 'hex');
  }
  if (keyStr.length >= 16) {
    return createHash('sha256').update(keyStr).digest();
  }
  throw new BeaconError({
    code: 'INVALID_MASTER_KEY',
    category: 'validation',
    message: 'BREEFER_MASTER_KEY must be a 64-char hex string or passphrase >= 16 chars.',
    fixHint: 'Generate one with: openssl rand -hex 32',
  });
}

/**
 * Envelope-encrypted secret store using AES-256-GCM:
 * - Each credential gets a fresh 256-bit Data Encryption Key (DEK).
 * - The DEK encrypts the JSON secret payload.
 * - The Master Key (KEK) wraps the DEK.
 */
export class EnvelopeSecretStore implements SecretStore {
  private readonly repo: CredentialRepository;
  private readonly masterKey: Buffer;

  constructor(repo: CredentialRepository, masterKey?: Buffer) {
    this.repo = repo;
    this.masterKey = masterKey ?? resolveMasterKey();
  }

  public async listCredentials(
    params: PaginationParams,
  ): Promise<PaginatedResult<CredentialRecord>> {
    return this.repo.list(params);
  }

  public async saveSecret(input: {
    id?: string;
    name: string;
    type: string;
    data: Record<string, string>;
  }): Promise<CredentialRecord> {
    const id = input.id ?? randomUUID();
    const now = new Date().toISOString();
    const existing = input.id ? await this.repo.getEnvelopeById(input.id) : null;

    const maskedPreview: Record<string, string> = {};
    for (const [k, v] of Object.entries(input.data)) {
      maskedPreview[k] = maskSecretValue(v);
    }

    const dek = randomBytes(32);
    const dataIv = randomBytes(12);
    const dataCipher = createCipheriv('aes-256-gcm', dek, dataIv);
    const plaintext = Buffer.from(JSON.stringify(input.data), 'utf8');
    const ciphertext = Buffer.concat([dataCipher.update(plaintext), dataCipher.final()]);
    const dataAuthTag = dataCipher.getAuthTag();

    const dekIv = randomBytes(12);
    const dekCipher = createCipheriv('aes-256-gcm', this.masterKey, dekIv);
    const encryptedDek = Buffer.concat([dekCipher.update(dek), dekCipher.final()]);
    const dekAuthTag = dekCipher.getAuthTag();

    const envelope: EncryptedCredentialEnvelope = {
      id,
      name: input.name,
      type: input.type,
      maskedPreview,
      encryptedDek: encryptedDek.toString('base64'),
      dekIv: dekIv.toString('base64'),
      dekAuthTag: dekAuthTag.toString('base64'),
      ciphertext: ciphertext.toString('base64'),
      dataIv: dataIv.toString('base64'),
      dataAuthTag: dataAuthTag.toString('base64'),
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };

    await this.repo.saveEnvelope(envelope);

    return {
      id: envelope.id,
      name: envelope.name,
      type: envelope.type,
      maskedPreview: envelope.maskedPreview,
      createdAt: envelope.createdAt,
      updatedAt: envelope.updatedAt,
    };
  }

  public async decryptForExecution(credentialId: string): Promise<Record<string, string>> {
    const envelope = await this.repo.getEnvelopeById(credentialId);
    if (!envelope) {
      throw new BeaconError({
        code: 'CREDENTIAL_NOT_FOUND',
        category: 'not_found',
        message: `Credential "${credentialId}" was not found.`,
        fixHint: 'Create or re-select a valid credential in Settings -> Credentials.',
      });
    }

    try {
      const dekDecipher = createDecipheriv(
        'aes-256-gcm',
        this.masterKey,
        Buffer.from(envelope.dekIv, 'base64'),
      );
      dekDecipher.setAuthTag(Buffer.from(envelope.dekAuthTag, 'base64'));
      const dek = Buffer.concat([
        dekDecipher.update(Buffer.from(envelope.encryptedDek, 'base64')),
        dekDecipher.final(),
      ]);

      const dataDecipher = createDecipheriv(
        'aes-256-gcm',
        dek,
        Buffer.from(envelope.dataIv, 'base64'),
      );
      dataDecipher.setAuthTag(Buffer.from(envelope.dataAuthTag, 'base64'));
      const plaintext = Buffer.concat([
        dataDecipher.update(Buffer.from(envelope.ciphertext, 'base64')),
        dataDecipher.final(),
      ]);

      return JSON.parse(plaintext.toString('utf8')) as Record<string, string>;
    } catch (err) {
      throw new BeaconError({
        code: 'CREDENTIAL_DECRYPT_FAILED',
        category: 'auth',
        message: `Failed to decrypt credential "${envelope.name}".`,
        fixHint: 'Verify that BREEFER_MASTER_KEY matches the key used when saving the credential.',
        cause: err,
      });
    }
  }

  public async deleteSecret(credentialId: string): Promise<boolean> {
    return this.repo.delete(credentialId);
  }
}
