import { z } from 'zod';
import { upsertMany } from '../src/features/catalog/repository';
import { upsertAdmin } from '../src/features/auth/repository';
import { hashPassword } from '../src/features/auth/password';
import { products } from './seed-data';

const adminEnvSchema = z.object({
  ADMIN_EMAIL: z.email(),
  ADMIN_PASSWORD: z.string().min(8),
});

try {
  await upsertMany(products);
  console.log(`Seed OK: ${products.length} products upserted.`);

  // Admin opcional: idempotente por email (upsert con rol admin).
  const adminEnv = adminEnvSchema.safeParse({
    ADMIN_EMAIL: process.env.ADMIN_EMAIL,
    ADMIN_PASSWORD: process.env.ADMIN_PASSWORD,
  });

  if (adminEnv.success) {
    const passwordHash = await hashPassword(adminEnv.data.ADMIN_PASSWORD);
    await upsertAdmin(adminEnv.data.ADMIN_EMAIL, passwordHash);
    console.log(`Admin OK: ${adminEnv.data.ADMIN_EMAIL} (role=admin)`);
  } else {
    console.log(
      'Admin seed omitido: definí ADMIN_EMAIL (email válido) y ADMIN_PASSWORD (mín. 8) en .env para crearlo.',
    );
  }

  process.exit(0);
} catch (error) {
  console.error('Seed FAILED:', error);
  process.exit(1);
}
