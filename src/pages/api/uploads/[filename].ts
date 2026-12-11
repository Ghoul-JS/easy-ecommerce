import type { APIRoute } from 'astro';
import { defaultMediaStorage } from '../../../features/media/storage';

/**
 * GET /api/uploads/[filename] — sirve imágenes subidas con validación estricta de ruta y MIME.
 */
export const GET: APIRoute = async ({ params }) => {
  const filename = params.filename ?? '';
  const result = await defaultMediaStorage.readUpload(filename);

  if (!result) {
    return new Response('Not found', { status: 404 });
  }

  return new Response(Buffer.from(result.bytes), {
    status: 200,
    headers: {
      'Content-Type': result.contentType,
      'Cache-Control': 'public, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
    },
  });
};
