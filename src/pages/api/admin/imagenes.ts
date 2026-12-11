import type { APIRoute } from 'astro';
import { defaultMediaStorage } from '../../../features/media/storage';
import { MAX_IMAGE_BYTES, MediaValidationError } from '../../../features/media/validation';

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

/**
 * GET /api/admin/imagenes — lista imágenes subidas y del catálogo estático (solo admin).
 */
export const GET: APIRoute = async ({ locals }) => {
  if (locals.user?.role !== 'admin') {
    return json({ error: 'No autorizado' }, 403);
  }

  const items = await defaultMediaStorage.list();
  return json({ items }, 200);
};

/**
 * POST /api/admin/imagenes — sube y valida una imagen raster desde el panel admin.
 */
export const POST: APIRoute = async ({ request, locals }) => {
  if (locals.user?.role !== 'admin') {
    return json({ error: 'No autorizado' }, 403);
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return json({ error: 'Seleccioná un archivo de imagen.' }, 400);
  }

  const file = formData.get('file');
  if (!(file instanceof File)) {
    return json({ error: 'Seleccioná un archivo de imagen.' }, 400);
  }

  if (file.size > MAX_IMAGE_BYTES) {
    return json({ error: 'La imagen supera el máximo permitido de 5 MB.' }, 413);
  }

  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const item = await defaultMediaStorage.save({
      originalName: file.name,
      bytes,
    });
    return json({ item }, 201);
  } catch (error) {
    if (error instanceof MediaValidationError) {
      return json({ error: error.message }, error.status);
    }
    throw error;
  }
};
