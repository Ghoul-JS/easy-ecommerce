import mongoose, { Schema, type Model } from 'mongoose';

export interface Product {
  slug: string;
  name: string;
  description: string;
  price: number;
  stock: number;
  image: string;
}

const productSchema = new Schema<Product>({
  slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
  name: { type: String, required: true, trim: true },
  description: { type: String, required: true },
  price: { type: Number, required: true, min: 1 },
  stock: { type: Number, required: true, min: 0, validate: Number.isInteger },
  image: { type: String, required: true },
});

// Reuse the model across HMR reloads to avoid OverwriteModelError.
export const ProductModel: Model<Product> =
  (mongoose.models.Product as Model<Product>) ??
  mongoose.model<Product>('Product', productSchema);
