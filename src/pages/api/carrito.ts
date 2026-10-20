import type { APIRoute } from 'astro';
import { cartActionError, cartActionSchema } from '../../features/cart/model';
import { addItem, removeItem, updateItem } from '../../features/cart/service';
import { findBySlug } from '../../features/catalog/repository';

/**
 * POST /api/carrito — add/update/remove con campo `intent` (patrón Fase 2).
 * Requiere sesión (la Fase 3 es solo para usuarios logueados).
 * Errores → PRG a /carrito?error= (enlaces y forms siguen funcionando).
 */
export const POST: APIRoute = async ({ request, locals, session, redirect }) => {
  if (!locals.user || !session) return redirect('/login');

  const formData = await request.formData();
  const parsed = cartActionSchema.safeParse(Object.fromEntries(formData.entries()));
  if (!parsed.success) {
    return redirect(
      `/carrito?error=${encodeURIComponent(cartActionError(parsed.error.issues))}`,
    );
  }

  const { intent, slug, qty } = parsed.data;

  if (intent === 'add') {
    const product = await findBySlug(slug);
    if (!product) {
      return redirect(`/carrito?error=${encodeURIComponent('Producto inexistente')}`);
    }
    await addItem(session, { slug, qty: qty! });
  } else if (intent === 'update') {
    await updateItem(session, slug, qty!);
  } else {
    await removeItem(session, slug);
  }

  return redirect('/carrito');
};
