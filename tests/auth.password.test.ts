import { describe, expect, it } from 'vitest';
import { hashPassword, verifyPassword } from '../src/features/auth/password';

describe('scrypt password hashing', () => {
  it('hashes with the scrypt$<salt>$<hash> format', async () => {
    const stored = await hashPassword('secreta-123');
    // salt 16B → 32 hex; key 32B → 64 hex
    expect(stored).toMatch(/^scrypt\$[0-9a-f]{32}\$[0-9a-f]{64}$/);
  });

  it('verifies the correct password', async () => {
    const stored = await hashPassword('secreta-123');
    await expect(verifyPassword('secreta-123', stored)).resolves.toBe(true);
  });

  it('rejects a wrong password', async () => {
    const stored = await hashPassword('secreta-123');
    await expect(verifyPassword('secreta-124', stored)).resolves.toBe(false);
  });

  it('rejects malformed stored values', async () => {
    await expect(verifyPassword('x', 'plaintext')).resolves.toBe(false);
    await expect(verifyPassword('x', 'scrypt$zz$zz')).resolves.toBe(false);
    await expect(verifyPassword('x', '')).resolves.toBe(false);
  });

  it('salts every hash differently', async () => {
    const first = await hashPassword('misma-clave');
    const second = await hashPassword('misma-clave');
    expect(first).not.toBe(second);
    await expect(verifyPassword('misma-clave', first)).resolves.toBe(true);
    await expect(verifyPassword('misma-clave', second)).resolves.toBe(true);
  });
});
