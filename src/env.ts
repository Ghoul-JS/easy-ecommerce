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
  MP_ACCESS_TOKEN: process.env.MP_ACCESS_TOKEN ?? viteEnv?.MP_ACCESS_TOKEN,
  MP_WEBHOOK_SECRET: process.env.MP_WEBHOOK_SECRET ?? viteEnv?.MP_WEBHOOK_SECRET,
  SHIPPING_COST_COP: process.env.SHIPPING_COST_COP ?? viteEnv?.SHIPPING_COST_COP,
  APP_URL: process.env.APP_URL ?? viteEnv?.APP_URL,
});
