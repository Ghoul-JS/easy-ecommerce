import type { APIRoute } from 'astro';
import { create } from '../../../../features/catalog/repository';
import { productFormError, productInputSchema } from '../../../../features/catalog/schemas';
import { isDuplicateKey } from '../../../../lib/mongo-errors';

/**
 * POST /api/admin/productos — alta de producto (solo admin).
 * Las APIs responden 403 (no redirect): la guardia de rol acá es de servidor,
 * la redirección a /login es cosa de las páginas.
 */
export const POST: APIRoute = async ({ request, locals, redirect }) => {
  if (locals.user?.role !== 'admin') {
    return new Response('Forbidden', { status: 403 });
  }

  const formData = await request.formData();
  const parsed = productInputSchema.safeParse(Object.fromEntries(formData.entries()));
  if (!parsed.success) {
    return redirect(
      `/admin/productos/nuevo?error=${encodeURIComponent(productFormError(parsed.error.issues))}`,
    );
  }

  try {
    await create(parsed.data);
  } catch (error) {
    if (isDuplicateKey(error)) {
      return redirect(
        `/admin/productos/nuevo?error=${encodeURIComponent('Ese slug ya existe')}`,
      );
    }
    throw error;
  }

  return redirect('/admin/productos');
};
