import { parseEnv } from './env.schema';

// Astro/Vite exposes .env values via import.meta.env — NOT process.env
// (verified empirically: process.env.MONGODB_URI is undefined in dev).
// Under plain Node (scripts run with tsx --env-file), import.meta.env does
// not exist and .env lands in process.env instead. Cover both runtimes;
// explicit process.env always wins so tests/CI can inject values.
const viteEnv = import.meta.env as
  | Record<string, string | undefined>
  | undefined;

export const env = parseEnv({
  MONGODB_URI: process.env.MONGODB_URI ?? viteEnv?.MONGODB_URI,
  UPSTASH_REDIS_REST_URL:
    process.env.UPSTASH_REDIS_REST_URL ?? viteEnv?.UPSTASH_REDIS_REST_URL,
  UPSTASH_REDIS_REST_TOKEN:
    process.env.UPSTASH_REDIS_REST_TOKEN ?? viteEnv?.UPSTASH_REDIS_REST_TOKEN,
  KV_REST_API_URL: process.env.KV_REST_API_URL ?? viteEnv?.KV_REST_API_URL,
  KV_REST_API_TOKEN: process.env.KV_REST_API_TOKEN ?? viteEnv?.KV_REST_API_TOKEN,
  PAYMENT_PROVIDER: process.env.PAYMENT_PROVIDER ?? viteEnv?.PAYMENT_PROVIDER,
  WOMPI_PUBLIC_KEY: process.env.WOMPI_PUBLIC_KEY ?? viteEnv?.WOMPI_PUBLIC_KEY,
  WOMPI_PRIVATE_KEY: process.env.WOMPI_PRIVATE_KEY ?? viteEnv?.WOMPI_PRIVATE_KEY,
  WOMPI_INTEGRITY_SECRET:
    process.env.WOMPI_INTEGRITY_SECRET ?? viteEnv?.WOMPI_INTEGRITY_SECRET,
  WOMPI_EVENTS_SECRET: process.env.WOMPI_EVENTS_SECRET ?? viteEnv?.WOMPI_EVENTS_SECRET,
  WOMPI_ENV: process.env.WOMPI_ENV ?? viteEnv?.WOMPI_ENV,
  MP_ACCESS_TOKEN: process.env.MP_ACCESS_TOKEN ?? viteEnv?.MP_ACCESS_TOKEN,
  MP_WEBHOOK_SECRET: process.env.MP_WEBHOOK_SECRET ?? viteEnv?.MP_WEBHOOK_SECRET,
  SHIPPING_COST_COP: process.env.SHIPPING_COST_COP ?? viteEnv?.SHIPPING_COST_COP,
  APP_URL: process.env.APP_URL ?? viteEnv?.APP_URL,
  GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID ?? viteEnv?.GOOGLE_CLIENT_ID,
  GOOGLE_CLIENT_SECRET:
    process.env.GOOGLE_CLIENT_SECRET ?? viteEnv?.GOOGLE_CLIENT_SECRET,
  GEMINI_API_KEY: process.env.GEMINI_API_KEY ?? viteEnv?.GEMINI_API_KEY,
  GEMINI_MODEL: process.env.GEMINI_MODEL ?? viteEnv?.GEMINI_MODEL,
});
