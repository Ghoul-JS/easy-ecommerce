import { parseEnv } from './env.schema';

// Astro exposes .env values via import.meta.env — NOT process.env
// (verified empirically: process.env.MONGODB_URI is undefined in dev).
// process.env takes precedence so tests/CI can inject values explicitly.
export const env = parseEnv({
  MONGODB_URI:
    process.env.MONGODB_URI ??
    (import.meta.env as Record<string, string | undefined>).MONGODB_URI,
});
