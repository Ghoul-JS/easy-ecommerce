// @ts-check
import { defineConfig } from 'astro/config';
import node from '@astrojs/node';
import { failFastEnv } from './src/lib/fail-fast-env';

// https://astro.build/config
export default defineConfig({
  output: 'server',
  adapter: node({
    mode: 'standalone',
  }),
  integrations: [failFastEnv()],
});
