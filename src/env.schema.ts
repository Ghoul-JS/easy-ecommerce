import { z } from 'zod';

const envSchema = z.object({
  MONGODB_URI: z.string().min(1),
  // Upstash Redis para sesiones en Vercel (opcional en dev local: usa fsLite).
  // Soporta tanto UPSTASH_REDIS_REST_* como KV_REST_API_* (inyectadas por Vercel Marketplace).
  UPSTASH_REDIS_REST_URL: z.url().optional(),
  UPSTASH_REDIS_REST_TOKEN: z.string().min(1).optional(),
  KV_REST_API_URL: z.url().optional(),
  KV_REST_API_TOKEN: z.string().min(1).optional(),
  // Pasarela de pagos activa: Wompi (Colombia) por defecto; Mercado Pago opcional.
  PAYMENT_PROVIDER: z.enum(['wompi', 'mercadopago']).default('wompi'),
  // Credenciales de Wompi (privadas salvo PUBLIC_KEY; se validan al iniciar checkout).
  WOMPI_PUBLIC_KEY: z.string().min(1).optional(),
  WOMPI_PRIVATE_KEY: z.string().min(1).optional(),
  WOMPI_INTEGRITY_SECRET: z.string().min(1).optional(),
  WOMPI_EVENTS_SECRET: z.string().min(1).optional(),
  WOMPI_ENV: z.enum(['sandbox', 'production']).optional(),
  // Token de Mercado Pago (privado, NUNCA exponer al cliente). Requerido solo
  // si PAYMENT_PROVIDER=mercadopago (validado lazily en el gateway factory).
  MP_ACCESS_TOKEN: z.string().min(1).optional(),
  // Secret para validar la firma HMAC de los webhooks de MP (opcional en dev local
  // sin tunnel; recomendado en producción — ver spec amendment #31).
  MP_WEBHOOK_SECRET: z.string().min(1).optional(),
  // Costo de envío fijo en COP. Nunca se acepta del cliente: siempre server-side.
  SHIPPING_COST_COP: z.coerce.number().int().min(0).default(10_000),
  // URL base pública para redirect-url / back_urls / webhooks de la pasarela.
  APP_URL: z.url().default('http://localhost:4321'),
  // Google OAuth 2.0 (opcional; si falta cualquiera, el login con Google informa que no está configurado).
  GOOGLE_CLIENT_ID: z.string().min(1).optional(),
  GOOGLE_CLIENT_SECRET: z.string().min(1).optional(),
  // Google Gemini API (tier gratuito en AI Studio, sin tarjeta). Opcional: si falta,
  // el chatbot híbrido sigue respondiendo FAQs y catálogo en vivo sin LLM.
  GEMINI_API_KEY: z.string().min(1).optional(),
  GEMINI_MODEL: z.string().min(1).default('gemini-2.5-flash'),
});

export type Env = z.infer<typeof envSchema>;

/**
 * Single source of truth for env validation: used by src/env.ts (runtime)
 * and by the fail-fast-env integration (dev server startup).
 */
export function parseEnv(input: Record<string, string | undefined>): Env {
  const normalized: Record<string, string | undefined> = {};
  for (const [key, value] of Object.entries(input)) {
    normalized[key] = value === '' ? undefined : value;
  }
  const parsed = envSchema.safeParse(normalized);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `  - ${issue.path.join('.') || '(root)'}: ${issue.message}`)
      .join('\n');
    throw new Error(
      `Environment validation failed:\n${details}\n` +
        `Fix your .env file (see .env.example).`,
    );
  }
  return parsed.data;
}
