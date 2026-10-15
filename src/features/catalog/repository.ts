import { connectDB } from '../../lib/db';
import { ProductModel, type Product } from './model';

export async function findAll(): Promise<Product[]> {
  await connectDB();
  return ProductModel.find().sort({ name: 1 }).lean().exec();
}

export async function findBySlug(slug: string): Promise<Product | null> {
  await connectDB();
  return ProductModel.findOne({ slug }).lean().exec();
}

/**
 * Idempotent: re-running the seed upserts by slug instead of duplicating.
 */
export async function upsertMany(items: Product[]): Promise<void> {
  await connectDB();
  await ProductModel.bulkWrite(
    items.map((item) => ({
      updateOne: {
        filter: { slug: item.slug },
        update: { $set: item },
        upsert: true,
      },
    })),
  );
}
