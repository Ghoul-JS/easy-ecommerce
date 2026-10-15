/// <reference types="vitest/config" />
import { getViteConfig } from 'astro/config';

export default getViteConfig({
  test: {
    environment: 'node',
    // mongodb-memory-server may download its binary on first run,
    // and memory-server boot + seed upserts can exceed the 5s default.
    testTimeout: 30_000,
    hookTimeout: 120_000,
    // Tests must never touch Atlas: override any .env value so env.ts
    // validation passes without a real connection string.
    env: {
      MONGODB_URI: 'mongodb://127.0.0.1:27017/vitest-never-connected',
    },
  },
});
