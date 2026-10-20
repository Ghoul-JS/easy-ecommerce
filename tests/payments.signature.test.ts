import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { verifyWebhookSignature } from '../src/features/payments/signature';

const SECRET = 'webhook-secret-de-prueba';
const DATA_ID = '12345678';
const REQUEST_ID = 'req-abc-999';
const NOW = 1_800_000_000; // fijo: nada de relojes en tests

function sign(ts: number, secret = SECRET): string {
  const manifest = `id:${DATA_ID};request-id:${REQUEST_ID};ts:${ts};`;
  return createHmac('sha256', secret).update(manifest).digest('hex');
}

function input(overrides: Partial<Parameters<typeof verifyWebhookSignature>[0]> = {}) {
  return {
    xSignature: `ts:${NOW},v1:${sign(NOW)}`,
    xRequestId: REQUEST_ID,
    dataId: DATA_ID,
    secret: SECRET,
    nowSeconds: NOW,
    ...overrides,
  };
}

describe('verifyWebhookSignature', () => {
  it('accepts a valid signature', () => {
    expect(verifyWebhookSignature(input())).toBe(true);
  });

  it('rejects a wrong secret', () => {
    expect(verifyWebhookSignature(input({ secret: 'otro-secret' }))).toBe(false);
  });

  it('rejects a tampered data id', () => {
    expect(verifyWebhookSignature(input({ dataId: '87654321' }))).toBe(false);
  });

  it('rejects missing headers', () => {
    expect(verifyWebhookSignature(input({ xSignature: null }))).toBe(false);
    expect(verifyWebhookSignature(input({ xRequestId: null }))).toBe(false);
    expect(verifyWebhookSignature(input({ dataId: null }))).toBe(false);
  });

  it('rejects a malformed x-signature', () => {
    expect(verifyWebhookSignature(input({ xSignature: 'basura,total' }))).toBe(false);
  });

  it('rejects timestamps outside the tolerance window', () => {
    const oldTs = NOW - 600; // 10 min atrás, tolerancia default 5 min
    const xSignature = `ts:${oldTs},v1:${sign(oldTs)}`;
    expect(verifyWebhookSignature(input({ xSignature }))).toBe(false);
  });
});
