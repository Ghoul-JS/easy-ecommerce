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

/** Admin: alta de producto. Lanza E11000 si el slug ya existe. */
export async function create(item: Product): Promise<void> {
  await connectDB();
  await ProductModel.create(item);
}

/**
 * Admin: edición completa por clave natural (slug único).
 * Devuelve false si el slug del route no existe. Lanza E11000 si
 * el NUEVO slug ya pertenece a otro producto.
 */
export async function updateBySlug(slug: string, item: Product): Promise<boolean> {
  await connectDB();
  const result = await ProductModel.updateOne({ slug }, { $set: item });
  return result.matchedCount > 0;
}

/** Admin: baja por clave natural. Devuelve false si no existía. */
export async function deleteBySlug(slug: string): Promise<boolean> {
  await connectDB();
  const result = await ProductModel.deleteOne({ slug });
  return result.deletedCount > 0;
}
