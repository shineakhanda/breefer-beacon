import { describe, expect, it } from 'vitest';
import { webhookTriggerNode } from '../index.js';

describe('@breefer/node-webhook-trigger', () => {
  it('accepts matching webhook requests and rejects invalid secret or method', async () => {
    const ok = await webhookTriggerNode.webhook?.(
      {
        method: 'POST',
        headers: { 'x-hook-secret': 'topsecret' },
        query: { env: 'prod' },
        body: { event: 'deploy' },
      },
      { httpMethod: 'POST', secretHeader: 'x-hook-secret', expectedSecret: 'topsecret' },
    );
    expect(ok?.accepted).toBe(true);
    expect(ok?.statusCode).toBe(202);

    const badSecret = await webhookTriggerNode.webhook?.(
      { method: 'POST', headers: { 'x-hook-secret': 'wrong' }, query: {}, body: {} },
      { httpMethod: 'POST', secretHeader: 'x-hook-secret', expectedSecret: 'topsecret' },
    );
    expect(badSecret?.accepted).toBe(false);
    expect(badSecret?.statusCode).toBe(401);

    const badMethod = await webhookTriggerNode.webhook?.(
      { method: 'GET', headers: {}, query: {}, body: {} },
      { httpMethod: 'POST' },
    );
    expect(badMethod?.accepted).toBe(false);
    expect(badMethod?.statusCode).toBe(405);
  });
});
