import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestMongo, MongoMemoryServer } from './helpers/memory-server';
import mongoose from 'mongoose';
import { connectDB } from '../src/lib/db';
import { findBySlug, reserveStock, restoreStock, upsertMany } from '../src/features/catalog/repository';
import type { Product } from '../src/features/catalog/model';

let mongod: MongoMemoryServer;

const product: Product = {
  slug: 'tester-stock',
  name: 'Tester Stock',
  description: 'Producto de prueba',
  price: 1000,
  stock: 3,
  image: '/img/tester.svg',
};

beforeAll(async () => {
  mongod = await createTestMongo();
  await connectDB(mongod.getUri('ecommerce-stock-test'));
}, 120_000);

beforeEach(async () => {
  await upsertMany([product]); // reset del stock ANTES de cada test (existe siempre)
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongod?.stop();
});

describe('reserveStock', () => {
  it('decrements stock when there is enough', async () => {
    expect(await reserveStock([{ slug: product.slug, qty: 2 }])).toBe(true);
    expect((await findBySlug(product.slug))?.stock).toBe(1);
  });

  it('rejects and leaves stock untouched when insufficient', async () => {
    expect(await reserveStock([{ slug: product.slug, qty: 5 }])).toBe(false);
    expect((await findBySlug(product.slug))?.stock).toBe(3);
  });

  it('lets exactly one of two concurrent reservations win', async () => {
    await reserveStock([{ slug: product.slug, qty: 2 }]); // deja el stock en 1
    const [a, b] = await Promise.all([
      reserveStock([{ slug: product.slug, qty: 1 }]),
      reserveStock([{ slug: product.slug, qty: 1 }]),
    ]);
    expect([a, b].filter(Boolean)).toHaveLength(1);
    expect((await findBySlug(product.slug))?.stock).toBe(0);
  });

  it('compensates already-reserved items when a later one fails', async () => {
    const reserved = await reserveStock([
      { slug: product.slug, qty: 1 },
      { slug: 'no-existe', qty: 1 },
    ]);
    expect(reserved).toBe(false);
    expect((await findBySlug(product.slug))?.stock).toBe(3); // restaurado
  });
});

describe('restoreStock', () => {
  it('returns stock to the product', async () => {
    await reserveStock([{ slug: product.slug, qty: 2 }]);
    await restoreStock([{ slug: product.slug, qty: 2 }]);
    expect((await findBySlug(product.slug))?.stock).toBe(3);
  });
});
