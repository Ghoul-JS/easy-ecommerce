import { env } from '../../env';
import type { AuthUser } from '../auth/service';
import type { CartLine } from '../cart/model';
import { reserveStock, restoreStock, type StockItem } from '../catalog/repository';
import type { PaymentInfo, PaymentsGateway } from '../payments/gateway';
import * as repository from './repository';

export type CheckoutResult = { ok: true; initPoint: string } | { ok: false; error: string };

/** Órdenes pending más viejas que esto se expiran en el próximo checkout. */
export const SWEEP_MAX_AGE_MS = 24 * 60 * 60 * 1000;

function toStockItems(
  items: Array<{ slug: string; qty: number }>,
): StockItem[] {
  return items.map((item) => ({ slug: item.slug, qty: item.qty }));
}

/**
 * Sweep perezoso (sin cron): expira órdenes pending con más de 24h y les
 * devuelve el stock. Idempotente POR DISEÑO: el restore solo corre si la
 * transición pending→expired tuvo éxito (matchedCount), así que repetir el
 * sweep jamás restaura dos veces.
 */
export async function sweepExpired(now: number = Date.now()): Promise<number> {
  const expired = await repository.findExpiredPending(new Date(now - SWEEP_MAX_AGE_MS));
  let count = 0;
  for (const order of expired) {
    if (await repository.transitionIfPending(order.id, 'expired')) {
      await restoreStock(toStockItems(order.items));
      count += 1;
    }
  }
  return count;
}

/**
 * Checkout completo (spec: payments). El caller (API route) hidrata y
 * re-precifica el carrito contra el catálogo; acá se orquesta:
 * sweep → reserva condicional de stock → Order pending → preferencia MP.
 * Si la preferencia falla: se restaura el stock y la orden queda cancelled.
 */
export async function checkout(
  user: AuthUser,
  lines: CartLine[],
  gateway: PaymentsGateway,
): Promise<CheckoutResult> {
  await sweepExpired();

  if (lines.length === 0) {
    return { ok: false, error: 'Tu carrito está vacío' };
  }

  const items = lines.map((line) => ({
    slug: line.slug,
    name: line.name,
    unitPrice: line.unitPrice,
    qty: line.qty,
    image: line.image,
  }));
  const subtotal = lines.reduce((sum, line) => sum + line.unitPrice * line.qty, 0);
  const shipping = env.SHIPPING_COST_COP;
  const total = subtotal + shipping;

  const reserved = await reserveStock(toStockItems(items));
  if (!reserved) {
    return { ok: false, error: 'Stock insuficiente para algunos productos de tu carrito' };
  }

  let order: repository.OrderRecord;
  try {
    order = await repository.createOrder({
      userId: user.id,
      email: user.email,
      items,
      shippingCost: shipping,
      total,
      status: 'pending',
    });
  } catch (error) {
    // Nunca dejar stock reservado sin orden que lo justifique.
    await restoreStock(toStockItems(items));
    throw error;
  }

  try {
    const preference = await gateway.createPreference({ orderId: order.id, lines, total, shipping });
    if (preference.preferenceId) {
      await repository.setPreferenceId(order.id, preference.preferenceId);
    }
    return { ok: true, initPoint: preference.initPoint };
  } catch (error) {
    if (await repository.transitionIfPending(order.id, 'cancelled')) {
      await restoreStock(toStockItems(items));
    }
    throw error;
  }
}

/**
 * Aplica el resultado REAL del pago (ya consultado en MP por el webhook).
 * Devuelve true si la transición tuvo efecto (para distinguir duplicados).
 */
export async function applyPaymentResult(payment: PaymentInfo): Promise<boolean> {
  const order = await repository.findById(payment.orderId);
  if (!order) return false; // Orden inexistente: notificación ajena — ignorar.

  if (payment.status === 'approved') {
    return repository.transitionIfPending(order.id, 'paid', payment.paymentId);
  }

  if (payment.status === 'rejected' || payment.status === 'cancelled' || payment.status === 'expired') {
    if (await repository.transitionIfPending(order.id, payment.status, payment.paymentId)) {
      await restoreStock(toStockItems(order.items));
      return true;
    }
    return false; // Ya estaba resuelta (pago tardío/repetido): sin efecto.
  }

  return false; // pending y estados intermedios: la orden sigue esperando.
}
