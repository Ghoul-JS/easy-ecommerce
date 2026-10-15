import mongoose from 'mongoose';
import { env } from '../env';

const g = globalThis as typeof globalThis & {
  __dbPromise?: Promise<mongoose.Connection>;
};

/**
 * Single cached connection per process: N requests reuse 1 connection
 * instead of opening a new one each time.
 */
export function connectDB(uri: string = env.MONGODB_URI): Promise<mongoose.Connection> {
  g.__dbPromise ??= mongoose.connect(uri).then((m) => m.connection);
  return g.__dbPromise;
}
