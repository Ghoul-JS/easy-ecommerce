import type { APIRoute } from 'astro';
import { env } from '../../../env';
import { applyPaymentResult } from '../../../features/orders/service';
import { defaultGateway } from '../../../features/payments/mp-gateway';
import { verifyWebhookSignature } from '../../../features/payments/signature';

/**
 * POST /api/webhooks/mercadopago — recibe notificaciones de MP.
 *
 * Reglas de seguridad (spec: payments + amendment #31):
 * 1. Si MP_WEBHOOK_SECRET está seteado → validar firma HMAC (401 si falla).
 * 2. El payload NUNCA es fuente de verdad: se re-consulta el pago real
 *    con getPayment(id) SIEMPRE antes de tocar la orden.
 * 3. Idempotencia: la transición atómica pending→estado absorbe duplicados.
 * 4. Se responde 200 rápido para acusar recepción (MP reintenta ante 5xx).
 */
export const POST: APIRoute = async ({ request, url }) => {
  // MP notifica por query (?data.id=…&type=payment) o por body (JSON o form).
  const contentType = request.headers.get('content-type') ?? '';
  let body: Record<string, unknown> = {};
  if (contentType.includes('application/json')) {
    body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  } else if (contentType.includes('application/x-www-form-urlencoded')) {
    body = Object.fromEntries((await request.formData().catch(() => new FormData())).entries());
  }

  const search = url.searchParams;
  const bodyNestedId =
    body.data && typeof body.data === 'object' && (body.data as { id?: unknown }).id != null
      ? String((body.data as { id?: unknown }).id)
      : undefined;
  const dataId =
    (body['data.id'] as string | undefined) ||
    bodyNestedId ||
    search.get('data.id') ||
    '';
  const type = (body.type as string | undefined) || search.get('type') || '';

  // Firma: obligatoria cuando hay secret configurado (producción/sandbox).
  if (env.MP_WEBHOOK_SECRET) {
    const valid = verifyWebhookSignature({
      xSignature: request.headers.get('x-signature'),
      xRequestId: request.headers.get('x-request-id'),
      dataId: dataId || null,
      secret: env.MP_WEBHOOK_SECRET,
    });
    if (!valid) return new Response('Invalid signature', { status: 401 });
  }

  // Solo interesan eventos de pago; el resto (merchant_order, etc.) se acusa
  // recepción y se ignora.
  if (type !== 'payment' || !dataId) {
    return new Response(null, { status: 200 });
  }

  const payment = await defaultGateway().getPayment(dataId);
  if (payment.orderId) {
    await applyPaymentResult(payment);
  }

  return new Response(null, { status: 200 });
};
