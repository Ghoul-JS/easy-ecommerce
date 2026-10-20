import { z } from 'zod';

const envSchema = z.object({
  MONGODB_URI: z.string().min(1),
  // Token de Mercado Pago (privado, NUNCA exponer al cliente). Requerido:
  // el fail-fast prefiere crashear al arrancar que descubrirlo en el primer pago.
  MP_ACCESS_TOKEN: z.string().min(1),
  // Secret para validar la firma HMAC de los webhooks (opcional en dev local
  // sin tunnel; recomendado en producción — ver spec amendment #31).
  MP_WEBHOOK_SECRET: z.string().min(1).optional(),
  // Costo de envío fijo en COP. Nunca se acepta del cliente: siempre server-side.
  SHIPPING_COST_COP: z.coerce.number().int().min(0).default(10_000),
  // URL base pública para back_urls / notification_url de Mercado Pago.
  APP_URL: z.url().default('http://localhost:4321'),
});

export type Env = z.infer<typeof envSchema>;

/**
 * Single source of truth for env validation: used by src/env.ts (runtime)
 * and by the fail-fast-env integration (dev server startup).
 */
export function parseEnv(input: Record<string, string | undefined>): Env {
  const parsed = envSchema.safeParse(input);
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
