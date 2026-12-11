import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import {
  buildWompiIntegritySignature,
  createWompiGateway,
  resolveWompiApiBase,
} from '../src/features/payments/wompi-gateway';
import { verifyWompiWebhookChecksum } from '../src/features/payments/wompi-signature';

function sha256(raw: string): string {
  return createHash('sha256').update(raw, 'utf8').digest('hex');
}

describe('buildWompiIntegritySignature', () => {
  it('matches the exact SHA-256 vector without expirationTime', () => {
    const signature = buildWompiIntegritySignature({
      reference: 'sk8-438k4-xmxm392-sn2m',
      amountInCents: 2490000,
      currency: 'COP',
      integritySecret: 'prod_integrity_Z5mMke9x0k8gpEwyjSoJR9uOeZRnqede',
    });

    const expected = sha256(
      'sk8-438k4-xmxm392-sn2m2490000COPprod_integrity_Z5mMke9x0k8gpEwyjSoJR9uOeZRnqede',
    );
    expect(signature).toBe(expected);
    expect(signature).toBe(
      '5a11d4efeecec6ef5730c07f09572b9ddc4c220a3230cd941e828e8bbc8e1f02',
    );
  });

  it('includes expirationTime concatenated without separators when provided', () => {
    const expirationTime = '2026-12-11T23:00:00.000Z';
    const signature = buildWompiIntegritySignature({
      reference: 'ord-999',
      amountInCents: 8990000,
      currency: 'COP',
      expirationTime,
      integritySecret: 'test_integrity_secret',
    });

    expect(signature).toBe(
      sha256(`ord-9998990000COP${expirationTime}test_integrity_secret`),
    );
  });
});

describe('resolveWompiApiBase', () => {
  it('defaults to sandbox for pub_test_ keys', () => {
    expect(resolveWompiApiBase('pub_test_123')).toBe('https://sandbox.wompi.co/v1');
  });

  it('auto-selects production for pub_prod_ keys when wompiEnv is omitted', () => {
    expect(resolveWompiApiBase('pub_prod_123')).toBe('https://production.wompi.co/v1');
  });

  it('honors explicit wompiEnv overrides regardless of key prefix', () => {
    expect(resolveWompiApiBase('pub_test_123', 'production')).toBe(
      'https://production.wompi.co/v1',
    );
    expect(resolveWompiApiBase('pub_prod_123', 'sandbox')).toBe(
      'https://sandbox.wompi.co/v1',
    );
  });
});

describe('createWompiGateway', () => {
  const FIXED_NOW = Date.parse('2026-06-01T12:00:00.000Z');
  const EXPECTED_EXPIRATION = '2026-06-02T12:00:00.000Z';

  it('builds a valid Wompi Web Checkout URL with all required query params', async () => {
    const gateway = createWompiGateway({
      publicKey: 'pub_test_abc123',
      privateKey: 'prv_test_xyz789',
      integritySecret: 'test_integrity_secret',
      appUrl: 'https://nomade.store///',
      now: () => FIXED_NOW,
    });

    const result = await gateway.createPreference({
      orderId: '665f1a2b3c4d5e6f7a8b9c0d',
      lines: [
        {
          slug: 'camiseta-negra',
          name: 'Camiseta Negra',
          unitPrice: 39_900,
          qty: 2,
          image: '/img/camiseta.jpg',
          stock: 10,
        },
      ],
      shipping: 10_000,
      total: 89_800,
    });

    expect(result.preferenceId).toBe('665f1a2b3c4d5e6f7a8b9c0d');

    const url = new URL(result.initPoint);
    expect(`${url.origin}${url.pathname}`).toBe('https://checkout.wompi.co/p/');
    expect(url.searchParams.get('public-key')).toBe('pub_test_abc123');
    expect(url.searchParams.get('currency')).toBe('COP');
    expect(url.searchParams.get('amount-in-cents')).toBe('8980000');
    expect(url.searchParams.get('reference')).toBe('665f1a2b3c4d5e6f7a8b9c0d');
    expect(url.searchParams.get('expiration-time')).toBe(EXPECTED_EXPIRATION);
    expect(url.searchParams.get('redirect-url')).toBe(
      'https://nomade.store/checkout/retorno',
    );
    expect(url.searchParams.get('signature:integrity')).toBe(
      buildWompiIntegritySignature({
        reference: '665f1a2b3c4d5e6f7a8b9c0d',
        amountInCents: 8_980_000,
        currency: 'COP',
        expirationTime: EXPECTED_EXPIRATION,
        integritySecret: 'test_integrity_secret',
      }),
    );
  });

  it('omits redirect-url for localhost/127.0.0.1 to avoid CloudFront WAF 403', async () => {
    for (const appUrl of [
      'http://localhost:4321',
      'http://127.0.0.1:4321',
      'http://[::1]:4321',
    ]) {
      const gateway = createWompiGateway({
        publicKey: 'pub_test_abc123',
        privateKey: 'prv_test_xyz789',
        integritySecret: 'test_integrity_secret',
        appUrl,
        now: () => FIXED_NOW,
      });

      const result = await gateway.createPreference({
        orderId: 'order-local-1',
        lines: [],
        shipping: 10_000,
        total: 39_900,
      });

      const url = new URL(result.initPoint);
      expect(url.searchParams.has('redirect-url')).toBe(false);
    }
  });

  it.each([
    ['APPROVED', 'approved'],
    ['DECLINED', 'rejected'],
    ['ERROR', 'rejected'],
    ['VOIDED', 'cancelled'],
    ['PENDING', 'pending'],
    ['UNKNOWN_FUTURE_STATUS', 'pending'],
  ] as const)(
    'getPayment maps Wompi status %s -> %s and sends Bearer auth header',
    async (wompiStatus, expectedStatus) => {
      const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
        new Response(
          JSON.stringify({
            data: {
              id: '15113-1710000000-12345',
              reference: 'order-abc',
              status: wompiStatus,
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      );

      const gateway = createWompiGateway({
        publicKey: 'pub_test_abc123',
        privateKey: 'prv_test_secret_key',
        integritySecret: 'test_integrity_secret',
        appUrl: 'http://localhost:4321',
        fetchImpl: fetchMock,
      });

      const info = await gateway.getPayment('15113-1710000000-12345');

      expect(fetchMock).toHaveBeenCalledTimes(1);
      const [calledUrl, init] = fetchMock.mock.calls[0]!;
      expect(calledUrl).toBe(
        'https://sandbox.wompi.co/v1/transactions/15113-1710000000-12345',
      );
      expect(init?.headers).toMatchObject({
        Authorization: 'Bearer prv_test_secret_key',
        Accept: 'application/json',
      });
      expect(info).toEqual({
        status: expectedStatus,
        orderId: 'order-abc',
        paymentId: '15113-1710000000-12345',
      });
    },
  );

  it('getPayment throws a clear error when Wompi responds with non-2xx HTTP status', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response('Unauthorized', { status: 401 }));

    const gateway = createWompiGateway({
      publicKey: 'pub_test_abc123',
      privateKey: 'prv_test_bad',
      integritySecret: 'test_integrity_secret',
      appUrl: 'http://localhost:4321',
      fetchImpl: fetchMock,
    });

    await expect(gateway.getPayment('tx-401')).rejects.toThrow(/401/);
  });
});

describe('verifyWompiWebhookChecksum', () => {
  const SECRET = 'test_events_2UfxL3210987654321';

  function buildEventPayload(options?: {
    id?: string;
    status?: string;
    amountInCents?: number;
    timestamp?: number | string;
    properties?: string[];
    secret?: string;
    uppercaseChecksum?: boolean;
  }) {
    const id = options?.id ?? '1234-1610641025-49201';
    const status = options?.status ?? 'APPROVED';
    const amountInCents = options?.amountInCents ?? 4490000;
    const timestamp = options?.timestamp ?? 1530291411;
    const properties = options?.properties ?? [
      'transaction.id',
      'transaction.status',
      'transaction.amount_in_cents',
    ];
    const secret = options?.secret ?? SECRET;

    const data: Record<string, unknown> = {
      transaction: {
        id,
        status,
        amount_in_cents: amountInCents,
        reference: 'order-42',
      },
    };

    const rawValues = properties.map((prop) => {
      const parts = prop.split('.');
      let cur: unknown = data;
      for (const p of parts) cur = (cur as Record<string, unknown>)[p];
      return String(cur);
    });
    let checksum = sha256(`${rawValues.join('')}${timestamp}${secret}`);
    if (options?.uppercaseChecksum) checksum = checksum.toUpperCase();

    return {
      event: 'transaction.updated',
      data,
      timestamp,
      signature: {
        properties,
        checksum,
      },
    };
  }

  it('accepts a valid Wompi event payload and case-insensitive checksum', () => {
    const payload = buildEventPayload();
    expect(verifyWompiWebhookChecksum(payload, SECRET)).toBe(true);

    const upperPayload = buildEventPayload({ uppercaseChecksum: true });
    expect(verifyWompiWebhookChecksum(upperPayload, SECRET)).toBe(true);
  });

  it('resolves signature.properties dynamically in the exact order sent by Wompi', () => {
    const payload = buildEventPayload({
      properties: [
        'transaction.reference',
        'transaction.amount_in_cents',
        'transaction.status',
      ],
    });
    expect(verifyWompiWebhookChecksum(payload, SECRET)).toBe(true);
  });

  it('rejects tampered amount or status', () => {
    const tamperedAmount = buildEventPayload();
    (tamperedAmount.data.transaction as { amount_in_cents: number }).amount_in_cents = 100;
    expect(verifyWompiWebhookChecksum(tamperedAmount, SECRET)).toBe(false);

    const tamperedStatus = buildEventPayload();
    (tamperedStatus.data.transaction as { status: string }).status = 'DECLINED';
    expect(verifyWompiWebhookChecksum(tamperedStatus, SECRET)).toBe(false);
  });

  it('rejects a wrong events secret', () => {
    const payload = buildEventPayload();
    expect(verifyWompiWebhookChecksum(payload, 'otro_secret')).toBe(false);
  });

  it('validates x-event-checksum header when provided', () => {
    const payload = buildEventPayload();
    expect(
      verifyWompiWebhookChecksum(payload, SECRET, payload.signature.checksum),
    ).toBe(true);
    expect(
      verifyWompiWebhookChecksum(
        payload,
        SECRET,
        payload.signature.checksum.toUpperCase(),
      ),
    ).toBe(true);
    expect(
      verifyWompiWebhookChecksum(payload, SECRET, '0'.repeat(64)),
    ).toBe(false);
  });

  it('rejects malformed payloads and missing properties', () => {
    expect(verifyWompiWebhookChecksum(null, SECRET)).toBe(false);
    expect(verifyWompiWebhookChecksum({}, SECRET)).toBe(false);

    const emptyProps = buildEventPayload();
    emptyProps.signature.properties = [];
    expect(verifyWompiWebhookChecksum(emptyProps, SECRET)).toBe(false);

    const missingProp = buildEventPayload();
    missingProp.signature.properties = ['transaction.does_not_exist'];
    expect(verifyWompiWebhookChecksum(missingProp, SECRET)).toBe(false);

    const objectProp = buildEventPayload();
    objectProp.signature.properties = ['transaction'];
    expect(verifyWompiWebhookChecksum(objectProp, SECRET)).toBe(false);
  });

  it('rejects prototype pollution property paths', () => {
    for (const dangerous of [
      '__proto__.polluted',
      'constructor.prototype',
      'transaction.constructor',
      'transaction.__proto__',
      'transaction.prototype',
    ]) {
      const payload = buildEventPayload();
      payload.signature.properties = [dangerous];
      expect(verifyWompiWebhookChecksum(payload, SECRET)).toBe(false);
    }
  });
});
