/// <reference types="vitest/config" />
import { getViteConfig } from 'astro/config';

export default getViteConfig({
  test: {
    environment: 'node',
    // mongodb-memory-server may download its binary on first run,
    // and memory-server boot + seed upserts can exceed the 5s default.
    testTimeout: 30_000,
    hookTimeout: 120_000,
    // Every DB suite boots its own mongod. Many instances in parallel
    // contend for disk on Windows and blow the startup window, so cap
    // concurrency (vitest 5: top-level `maxWorkers`, `poolOptions` is gone).
    maxWorkers: 2,
    // Tests must never touch Atlas: override any .env value so env.ts
    // validation passes without a real connection string. Same for the
    // Mercado Pago token: fake value, no network calls in tests.
    env: {
      MONGODB_URI: 'mongodb://127.0.0.1:27017/vitest-never-connected',
      MP_ACCESS_TOKEN: 'TEST-TOKEN-vitest-never-network',
    },
  },
});
