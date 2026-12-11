import type { APIRoute } from 'astro';
import { chatRequestSchema } from '../../features/chat/schemas';
import { chatService } from '../../features/chat/service';

function resolveClientKey(
  request: Request,
  userId: string | undefined,
  getClientAddress: () => string | undefined,
): string {
  if (userId) {
    return `user:${userId}`;
  }

  const forwarded = request.headers.get('x-forwarded-for');
  const forwardedIp = forwarded?.split(',')[0]?.trim();
  if (forwardedIp) {
    return `ip:${forwardedIp}`;
  }

  const realIp = request.headers.get('x-real-ip')?.trim();
  if (realIp) {
    return `ip:${realIp}`;
  }

  try {
    const addr = getClientAddress()?.trim();
    if (addr) {
      return `ip:${addr}`;
    }
  } catch {
    // Astro puede lanzar al leer clientAddress en contextos de test sin adapter.
  }

  return 'anonymous';
}

/**
 * POST /api/chat — Chatbot FAQ híbrido de NÓMADE.
 * Resuelve chips rápidos y consultas directas de FAQ/catálogo de forma determinista ($0)
 * y escala consultas abiertas a Google Gemini con rate limit y fallback seguro.
 */
export const POST: APIRoute = async (context) => {
  let rawBody: unknown;
  try {
    rawBody = await context.request.json();
  } catch {
    return Response.json(
      { error: 'Cuerpo JSON inválido.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const parsed = chatRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? 'Solicitud inválida.';
    return Response.json(
      { error: message },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const clientKey = resolveClientKey(
    context.request,
    context.locals.user?.id,
    () => context.clientAddress,
  );

  const result = await chatService.reply({
    chipId: parsed.data.chipId,
    message: parsed.data.message,
    history: parsed.data.history,
    clientKey,
  });

  const headers: Record<string, string> = {
    'Cache-Control': 'no-store',
  };
  if (result.status === 429 && result.retryAfterSeconds !== undefined) {
    headers['Retry-After'] = String(result.retryAfterSeconds);
  }

  return Response.json(result.body, {
    status: result.status,
    headers,
  });
};
