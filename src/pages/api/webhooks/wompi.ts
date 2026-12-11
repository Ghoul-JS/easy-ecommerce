import type { APIRoute } from 'astro';
import { env } from '../../../env';
import { applyPaymentResult } from '../../../features/orders/service';
import { getDefaultGateway } from '../../../features/payments';
import { verifyWompiWebhookChecksum } from '../../../features/payments/wompi-signature';

/**
 * POST /api/webhooks/wompi — recibe eventos de Wompi Colombia.
 *
 * Seguridad:
 * 1. Si WOMPI_EVENTS_SECRET está configurado → valida checksum SHA-256 (401 si falla).
 * 2. Nunca confía en el estado enviado en el payload: re-consulta la transacción
 *    real vía `getDefaultGateway().getPayment(txId)` antes de actualizar la orden.
 * 3. `applyPaymentResult` aplica transiciones atómicas e idempotentes.
 */
export const POST: APIRoute = async ({ request }) => {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'JSON inválido' }, { status: 400 });
  }

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return Response.json({ error: 'Payload inválido' }, { status: 400 });
  }

  if (env.WOMPI_EVENTS_SECRET) {
    const valid = verifyWompiWebhookChecksum(
      body,
      env.WOMPI_EVENTS_SECRET,
      request.headers.get('x-event-checksum'),
    );
    if (!valid) {
      return Response.json({ error: 'Invalid checksum' }, { status: 401 });
    }
  }

  const payload = body as {
    event?: unknown;
    data?: { transaction?: { id?: unknown } };
  };

  if (payload.event !== 'transaction.updated') {
    return Response.json({ ignored: true }, { status: 200 });
  }

  const txId = payload.data?.transaction?.id;
  if (typeof txId !== 'string' || txId.trim() === '') {
    return Response.json({ error: 'Falta data.transaction.id' }, { status: 400 });
  }

  const payment = await getDefaultGateway().getPayment(txId);
  if (payment.orderId) {
    await applyPaymentResult(payment);
  }

  return Response.json({ ok: true }, { status: 200 });
};
