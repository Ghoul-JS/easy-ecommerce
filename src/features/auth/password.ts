import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

/**
 * scrypt (node:crypto): memory-hard y sin dependencias nativas.
 * Defaults de scrypt: N=16384, r=8, p=1 → 16MB de memoria (< maxmem 32MB).
 */
const PREFIX = 'scrypt';
const SALT_BYTES = 16;
const KEY_BYTES = 32;

function derive(plain: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(plain, salt, KEY_BYTES, (err, key) => (err ? reject(err) : resolve(key)));
  });
}

/** Formato almacenado: `scrypt$<saltHex>$<keyHex>` */
export async function hashPassword(plain: string): Promise<string> {
  const salt = randomBytes(SALT_BYTES);
  const key = await derive(plain, salt);
  return `${PREFIX}$${salt.toString('hex')}$${key.toString('hex')}`;
}

export async function verifyPassword(plain: string, stored: string): Promise<boolean> {
  const [prefix, saltHex, keyHex] = stored.split('$');
  if (prefix !== PREFIX || !saltHex || !keyHex) return false;

  const expected = Buffer.from(keyHex, 'hex');
  const actual = await derive(plain, Buffer.from(saltHex, 'hex'));
  // Comparación en tiempo constante: no filtrar por longitud ni por bytes.
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
