import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestMongo, MongoMemoryServer } from './helpers/memory-server';
import mongoose from 'mongoose';
import { connectDB } from '../src/lib/db';
import { findAll, findBySlug, upsertMany } from '../src/features/catalog/repository';
import { ProductModel } from '../src/features/catalog/model';
import { products } from '../scripts/seed-data';

let mongod: MongoMemoryServer;

beforeAll(async () => {
  mongod = await createTestMongo();
  // Seed the global connection cache with the in-memory server BEFORE any
  // repository call, so the default env.MONGODB_URI is never dialed.
  await connectDB(mongod.getUri('ecommerce-test'));
  // Ensure the unique index on slug exists so duplicates are rejected.
  await ProductModel.init();
}, 120_000);

afterAll(async () => {
  await mongoose.disconnect();
  await mongod?.stop();
});

beforeEach(async () => {
  await ProductModel.deleteMany({});
});

describe('catalog repository', () => {
  it('upsertMany persists all products', async () => {
    await upsertMany(products);
    const all = await findAll();
    expect(all).toHaveLength(products.length);
  });

  it('running the seed twice does not duplicate products', async () => {
    await upsertMany(products);
    await upsertMany(products);
    const all = await findAll();
    expect(all).toHaveLength(products.length);
  });

  it('findBySlug returns the matching product', async () => {
    await upsertMany(products);
    const found = await findBySlug('gorra-bordada');
    expect(found?.name).toBe('Gorra Bordada');
  });

  it('findBySlug returns null for an unknown slug', async () => {
    const found = await findBySlug('no-existe');
    expect(found).toBeNull();
  });

  it('rejects a duplicated slug at the database level', async () => {
    await upsertMany(products);
    const duplicate = new ProductModel(products[0]!);
    await expect(duplicate.save()).rejects.toThrow(/duplicate key|E11000/i);
  });
});
