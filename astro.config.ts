// @ts-check
import { defineConfig } from 'astro/config';
import node from '@astrojs/node';
import tailwindcss from '@tailwindcss/vite';
import { failFastEnv } from './src/lib/fail-fast-env';

// https://astro.build/config
export default defineConfig({
  output: 'server',
  adapter: node({
    mode: 'standalone',
  }),
  integrations: [failFastEnv()],
  vite: {
    // Tailwind v4 se integra como plugin de Vite (el viejo @astrojs/tailwind
    // ya no aplica). astro check / vitest heredan esta config vía getViteConfig.
    plugins: [tailwindcss()],
  },
});
