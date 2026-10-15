import { z } from 'zod';

const envSchema = z.object({
  MONGODB_URI: z.string().min(1),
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
