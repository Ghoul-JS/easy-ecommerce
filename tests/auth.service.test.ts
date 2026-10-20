import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestMongo, MongoMemoryServer } from './helpers/memory-server';
import mongoose from 'mongoose';
import { connectDB } from '../src/lib/db';
import { UserModel } from '../src/features/auth/model';
import {
  credentialsError,
  credentialsSchema,
  login,
  register,
} from '../src/features/auth/service';

let mongod: MongoMemoryServer;

beforeAll(async () => {
  mongod = await createTestMongo();
  await connectDB(mongod.getUri('ecommerce-auth-test'));
  await UserModel.init(); // índices únicos listos antes de probar duplicados
}, 120_000);

afterAll(async () => {
  await mongoose.disconnect();
  await mongod?.stop();
});

describe('register', () => {
  it('creates a customer and returns an AuthUser without passwordHash', async () => {
    const result = await register('Ana@Example.com', 'clave-larga-1');
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.user.role).toBe('customer');
      expect(result.user.email).toBe('ana@example.com'); // normalizado
      expect(result.user).not.toHaveProperty('passwordHash');
      expect(result.user.id).toMatch(/^[0-9a-f]{24}$/);
    }
  });

  it('rejects a duplicated email', async () => {
    await register('dup@test.co', 'clave-larga-1');
    const again = await register('dup@test.co', 'otra-clave-2');
    expect(again.ok).toBe(false);
    if (!again.ok) expect(again.error).toContain('registrado');
  });
});

describe('login', () => {
  it('accepts valid credentials', async () => {
    await register('login@test.co', 'clave-larga-1');
    const result = await login('login@test.co', 'clave-larga-1');
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.user.email).toBe('login@test.co');
  });

  it('rejects a wrong password with the generic message', async () => {
    await register('wrong@test.co', 'clave-larga-1');
    const result = await login('wrong@test.co', 'clave-equivocada');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe('Email o contraseña incorrectos');
  });

  it('rejects an unknown email with the SAME generic message (no enumera)', async () => {
    const result = await login('nadie@test.co', 'clave-larga-1');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe('Email o contraseña incorrectos');
  });
});

describe('credentialsSchema', () => {
  it('accepts valid credentials', () => {
    const parsed = credentialsSchema.safeParse({ email: 'a@b.co', password: '12345678' });
    expect(parsed.success).toBe(true);
  });

  it('rejects a short password with the Spanish message', () => {
    const parsed = credentialsSchema.safeParse({ email: 'a@b.co', password: '123' });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(credentialsError(parsed.error.issues)).toContain('8 caracteres');
    }
  });

  it('rejects an invalid email', () => {
    const parsed = credentialsSchema.safeParse({ email: 'no-es-email', password: '12345678' });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(credentialsError(parsed.error.issues)).toBe('Email inválido');
    }
  });
});
