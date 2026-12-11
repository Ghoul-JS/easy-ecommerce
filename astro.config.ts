// @ts-check
import { defineConfig, sessionDrivers } from 'astro/config';
import vercel from '@astrojs/vercel';
import tailwindcss from '@tailwindcss/vite';
import { failFastEnv } from './src/lib/fail-fast-env';

const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;

const useUpstashSession = Boolean(
  process.env.VERCEL ||
    (process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN),
);

// https://astro.build/config
export default defineConfig({
  output: 'server',
  adapter: vercel(),
  session: {
    ttl: SESSION_TTL_SECONDS,
    driver: useUpstashSession
      ? // Never pass url/token literals here: unstorage reads UPSTASH_REDIS_REST_URL
        // and UPSTASH_REDIS_REST_TOKEN from process.env at runtime so secrets are
        // never serialized into Astro's build manifest.
        sessionDrivers.upstash({ base: 'session', ttl: SESSION_TTL_SECONDS })
      : sessionDrivers.fsLite({ base: '.astro/sessions' }),
  },
  integrations: [failFastEnv()],
  vite: {
    // Tailwind v4 se integra como plugin de Vite (el viejo @astrojs/tailwind
    // ya no aplica). astro check / vitest heredan esta config vía getViteConfig.
    plugins: [tailwindcss()],
  },
});
