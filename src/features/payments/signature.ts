import { createHmac, timingSafeEqual } from 'node:crypto';

export interface WebhookSignatureInput {
  /** Header `x-signature` crudo: `ts:…,v1:…`. */
  xSignature: string | null;
  /** Header `x-request-id`. */
  xRequestId: string | null;
  /** `data.id` (query o body) que MP incluye en el manifiesto. */
  dataId: string | null;
  /** Secret configurado en el panel de MP → Webhooks. */
  secret: string;
  /** Tolerancia hacia atrás (default 5 min) para evitar replay. */
  toleranceSeconds?: number;
  nowSeconds?: number;
}

/**
 * Validación de la firma de webhooks de Mercado Pago (HMAC-SHA256).
 * Manifiesto: `id:{data.id};request-id:{x-request-id};ts:{ts};`
 * Comparación en tiempo constante; devuelve false ante cualquier problema
 * (headers faltantes, formato inválido, secret distinto o ts fuera de
 * tolerancia) — falla seguro.
 *
 * IMPORTANTE: esta firma es la PRIMERA línea de defensa, pero la defensa
 * primaria es re-consultar el pago real (getPayment). Nunca confiar en el
 * payload del webhook (spec amendment #31).
 */
export function verifyWebhookSignature(input: WebhookSignatureInput): boolean {
  const { xSignature, xRequestId, dataId, secret, toleranceSeconds = 300 } = input;
  const nowSeconds = input.nowSeconds ?? Math.floor(Date.now() / 1000);

  if (!xSignature || !xRequestId || !dataId) return false;

  // Parsear `ts:…,v1:…` (el orden de los campos puede variar).
  const parts = new Map<string, string>();
  for (const pair of xSignature.split(',')) {
    const [key, value] = pair.split(':', 2).map((s) => s.trim());
    if (key && value) parts.set(key, value);
  }
  const ts = parts.get('ts');
  const v1 = parts.get('v1');
  if (!ts || !v1) return false;

  const tsNumber = Number(ts);
  if (!Number.isFinite(tsNumber)) return false;
  if (Math.abs(nowSeconds - tsNumber) > toleranceSeconds) return false;

  const manifest = `id:${dataId};request-id:${xRequestId};ts:${ts};`;
  const expected = createHmac('sha256', secret).update(manifest).digest('hex');

  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(v1, 'utf8');
  return a.length === b.length && timingSafeEqual(a, b);
}
