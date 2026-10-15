import { upsertMany } from '../src/features/catalog/repository';
import { products } from './seed-data';

try {
  await upsertMany(products);
  console.log(`Seed OK: ${products.length} products upserted.`);
  process.exit(0);
} catch (error) {
  console.error('Seed FAILED:', error);
  process.exit(1);
}
