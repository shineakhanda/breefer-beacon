import { describe, expect, it } from 'vitest';
import {
  BeaconError,
  createLogger,
  interpolateTemplate,
  maskSecretValue,
  redactSecrets,
} from '../index.js';

describe('@breefer/core', () => {
  it('constructs structured BeaconError with fixHint', () => {
    const err = new BeaconError({
      code: 'AUTH_INVALID',
      category: 'auth',
      message: 'API key was rejected',
      fixHint: 'Update your credential in Settings -> Credentials.',
      retryable: false,
    });
    expect(err.category).toBe('auth');
    expect(err.toJSON().fixHint).toContain('Settings -> Credentials');
  });

  it('redacts sensitive keys and known secrets recursively', () => {
    const payload = {
      apiKey: 'secret-12345',
      nested: {
        header: 'Bearer secret-12345',
        safe: 'hello',
      },
    };
    const redacted = redactSecrets(payload, ['secret-12345']) as Record<string, unknown>;
    expect(redacted['apiKey']).toBe('[REDACTED]');
    expect((redacted['nested'] as Record<string, unknown>)['header']).toBe('Bearer [REDACTED]');
    expect((redacted['nested'] as Record<string, unknown>)['safe']).toBe('hello');
  });

  it('masks secret preview safely', () => {
    expect(maskSecretValue('abc')).toBe('****');
    expect(maskSecretValue('AIzaSyD1234567890')).toBe('AIza...7890');
  });

  it('interpolates template paths safely without eval', () => {
    const out = interpolateTemplate('Summarize {{input.title}} for {{input.meta.owner}}', {
      input: { title: 'Q4 Report', meta: { owner: 'ops' } },
    });
    expect(out).toBe('Summarize Q4 Report for ops');
  });

  it('logs structured JSON with correlation IDs and secret redaction', () => {
    const lines: string[] = [];
    const logger = createLogger(
      { service: 'test', correlationId: 'corr-1' },
      { sink: (l) => lines.push(l), secrets: () => ['my-raw-token'] },
    );
    logger.info('Executing step', { tokenEcho: 'val=my-raw-token' });
    expect(lines).toHaveLength(1);
    const parsed = JSON.parse(lines[0] ?? '{}') as Record<string, unknown>;
    expect(parsed['correlationId']).toBe('corr-1');
    expect(parsed['tokenEcho']).toBe('val=[REDACTED]');
  });
});
