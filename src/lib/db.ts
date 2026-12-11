import mongoose from 'mongoose';
import { env } from '../env';

const g = globalThis as typeof globalThis & {
  __dbPromise?: Promise<mongoose.Connection>;
};

/**
 * Single cached connection per process: N requests reuse 1 connection
 * instead of opening a new one each time.
 * Clears the cached promise on rejection so transient network failures
 * never permanently poison warm serverless instances.
 */
export function connectDB(uri: string = env.MONGODB_URI): Promise<mongoose.Connection> {
  g.__dbPromise ??= mongoose
    .connect(uri, { serverSelectionTimeoutMS: 10_000 })
    .then((m) => m.connection)
    .catch((err) => {
      g.__dbPromise = undefined;
      throw err;
    });
  return g.__dbPromise;
}
