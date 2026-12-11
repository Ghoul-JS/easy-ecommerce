/// <reference types="vitest/config" />
import { getViteConfig } from 'astro/config';
import { configDefaults } from 'vitest/config';

export default getViteConfig({
  test: {
    exclude: [...configDefaults.exclude, '**/.kilo/**'],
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
    // validation passes without a real connection string. Same for payment
    // gateway keys: fake values, no network calls in tests.
    env: {
      MONGODB_URI: 'mongodb://127.0.0.1:27017/vitest-never-connected',
      PAYMENT_PROVIDER: 'wompi',
      WOMPI_PUBLIC_KEY: 'pub_test_vitest-never-network',
      WOMPI_PRIVATE_KEY: 'prv_test_vitest-never-network',
      WOMPI_INTEGRITY_SECRET: 'test_integrity_vitest-never-network',
      WOMPI_EVENTS_SECRET: 'test_events_vitest-never-network',
      MP_ACCESS_TOKEN: 'TEST-TOKEN-vitest-never-network',
    },
  },
});
