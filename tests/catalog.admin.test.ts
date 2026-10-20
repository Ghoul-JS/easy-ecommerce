import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestMongo, MongoMemoryServer } from './helpers/memory-server';
import mongoose from 'mongoose';
import { connectDB } from '../src/lib/db';
import {
  create,
  deleteBySlug,
  findAll,
  findBySlug,
  updateBySlug,
} from '../src/features/catalog/repository';
import type { Product } from '../src/features/catalog/model';

let mongod: MongoMemoryServer;

const product: Product = {
  slug: 'tester-producto',
  name: 'Tester',
  description: 'Producto de prueba',
  price: 1000,
  stock: 5,
  image: '/img/tester.svg',
};

beforeAll(async () => {
  mongod = await createTestMongo();
  await connectDB(mongod.getUri('ecommerce-admin-test'));
}, 120_000);

afterAll(async () => {
  await mongoose.disconnect();
  await mongod?.stop();
});

describe('admin product mutations', () => {
  it('creates a product visible in the catalog', async () => {
    await create(product);
    const found = await findBySlug(product.slug);
    expect(found?.name).toBe('Tester');
    const all = await findAll();
    expect(all.some((p) => p.slug === product.slug)).toBe(true);
  });

  it('rejects a duplicated slug without overwriting (E11000)', async () => {
    await expect(create({ ...product, name: 'Intruso' })).rejects.toMatchObject({
      code: 11000,
    });
    const found = await findBySlug(product.slug);
    expect(found?.name).toBe('Tester'); // el original sigue intacto
  });

  it('updates price and stock by slug', async () => {
    const updated = await updateBySlug(product.slug, {
      ...product,
      price: 2500,
      stock: 9,
    });
    expect(updated).toBe(true);
    const found = await findBySlug(product.slug);
    expect(found?.price).toBe(2500);
    expect(found?.stock).toBe(9);
  });

  it('returns false when the slug does not exist', async () => {
    expect(await updateBySlug('no-existe', product)).toBe(false);
    expect(await deleteBySlug('no-existe')).toBe(false);
  });

  it('deletes by slug → disappears from the catalog', async () => {
    expect(await deleteBySlug(product.slug)).toBe(true);
    expect(await findBySlug(product.slug)).toBeNull();
  });
});
