import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestMongo, MongoMemoryServer } from './helpers/memory-server';
import mongoose from 'mongoose';
import { connectDB } from '../src/lib/db';
import { UserModel } from '../src/features/auth/model';

let mongod: MongoMemoryServer;

beforeAll(async () => {
  mongod = await createTestMongo();
  await connectDB(mongod.getUri('ecommerce-user-test'));
  await UserModel.init();
}, 120_000);

afterAll(async () => {
  await mongoose.disconnect();
  await mongod?.stop();
});

describe('user model', () => {
  it('defaults to the customer role', async () => {
    const doc = await UserModel.create({ email: 'rol@test.co', passwordHash: 'scrypt$x$y' });
    expect(doc.role).toBe('customer');
  });

  it('lowercases and trims the email', async () => {
    const doc = await UserModel.create({ email: '  MAYUS@Test.CO ', passwordHash: 'h' });
    expect(doc.email).toBe('mayus@test.co');
  });

  it('rejects a duplicated email (índice único)', async () => {
    await UserModel.create({ email: 'dup@test.co', passwordHash: 'h1' });
    await expect(
      UserModel.create({ email: 'dup@test.co', passwordHash: 'h2' }),
    ).rejects.toMatchObject({ code: 11000 });
  });

  it('hides passwordHash from toJSON and from regular queries', async () => {
    const created = await UserModel.create({
      email: 'oculto@test.co',
      passwordHash: 'scrypt$secret$hash',
    });

    expect(created.toJSON()).not.toHaveProperty('passwordHash');

    const found = await UserModel.findOne({ email: 'oculto@test.co' }).lean();
    expect(found).not.toHaveProperty('passwordHash');

    const withHash = await UserModel.findOne({ email: 'oculto@test.co' })
      .select('+passwordHash')
      .lean();
    expect(withHash?.passwordHash).toBe('scrypt$secret$hash');
  });

  it('requires email and passwordHash', async () => {
    await expect(UserModel.create({})).rejects.toThrow();
  });
});
