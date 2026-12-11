import type { APIRoute } from 'astro';
import { getDetailedCart } from '../../features/cart/service';
import { checkout } from '../../features/orders/service';
import { getDefaultGateway } from '../../features/payments';

/**
 * POST /api/checkout — solo usuarios logueados (decisión de negocio Fase 3).
 * El carrito se RE-PRECIFICA contra el catálogo acá (nunca se confía en
 * nada guardado), la orden reserva stock y se redirige al checkout hosted
 * del proveedor configurado (Wompi por defecto, o Mercado Pago).
 */
export const POST: APIRoute = async ({ locals, session, redirect }) => {
  if (!locals.user || !session) return redirect('/login');

  try {
    const cart = await getDetailedCart(session);
    // El servicio recalcula total+envío server-side desde env (fuente única).
    const result = await checkout(locals.user, cart.lines, getDefaultGateway());

    if (!result.ok) {
      return redirect(`/carrito?error=${encodeURIComponent(result.error)}`);
    }
    return redirect(result.initPoint);
  } catch (error) {
    console.error('[checkout] error creando la preferencia:', error);
    return redirect(
      `/carrito?error=${encodeURIComponent(
        'No pudimos iniciar el pago. Intenta nuevamente en unos minutos.',
      )}`,
    );
  }
};
