import type { APIRoute } from 'astro';
import { deleteBySlug, updateBySlug } from '../../../../features/catalog/repository';
import { productFormError, productInputSchema } from '../../../../features/catalog/schemas';
import { isDuplicateKey } from '../../../../lib/mongo-errors';

/**
 * POST /api/admin/productos/:slug — edición o eliminación según campo `intent`
 * (dos forms HTML progresivos, cero JavaScript obligatorio). Solo admin.
 * Ruta por slug: es la clave natural única del catálogo (no hay CastError de ObjectId).
 */
export const POST: APIRoute = async ({ request, params, locals, redirect }) => {
  if (locals.user?.role !== 'admin') {
    return new Response('Forbidden', { status: 403 });
  }

  const slug = params.slug;
  if (!slug) return new Response('Not found', { status: 404 });

  const formData = await request.formData();

  if (formData.get('intent') === 'delete') {
    const deleted = await deleteBySlug(slug);
    if (!deleted) {
      return new Response('Not found', { status: 404 });
    }
    return redirect('/admin/productos');
  }

  const parsed = productInputSchema.safeParse(Object.fromEntries(formData.entries()));
  if (!parsed.success) {
    return redirect(
      `/admin/productos/${encodeURIComponent(slug)}?error=${encodeURIComponent(productFormError(parsed.error.issues))}`,
    );
  }

  try {
    const updated = await updateBySlug(slug, parsed.data);
    if (!updated) {
      return redirect(`/admin/productos?error=${encodeURIComponent('Producto no encontrado')}`);
    }
  } catch (error) {
    if (isDuplicateKey(error)) {
      return redirect(
        `/admin/productos/${encodeURIComponent(slug)}?error=${encodeURIComponent('Ese slug ya existe')}`,
      );
    }
    throw error;
  }

  return redirect('/admin/productos');
};
