import { connectDB } from '../../lib/db';
import { UserModel, type User } from './model';

function normalize(email: string): string {
  return email.trim().toLowerCase();
}

export type UserRecord = User & { _id: unknown };
export type UserWithHash = UserRecord;

export async function findByEmail(email: string): Promise<UserWithHash | null> {
  await connectDB();
  // select('+passwordHash'): el campo es select:false — solo lo pide el login.
  return UserModel.findOne({ email: normalize(email) })
    .select('+passwordHash')
    .lean()
    .exec();
}

export async function findByGoogleId(googleId: string): Promise<UserRecord | null> {
  await connectDB();
  return UserModel.findOne({ googleId: googleId.trim() }).lean().exec();
}

export async function findById(id: string): Promise<UserRecord | null> {
  await connectDB();
  return UserModel.findById(id).lean().exec();
}

export async function create(email: string, passwordHash: string): Promise<UserRecord> {
  await connectDB();
  return UserModel.create({ email: normalize(email), passwordHash });
}

export async function createWithGoogle(email: string, googleId: string): Promise<UserRecord> {
  await connectDB();
  return UserModel.create({
    email: normalize(email),
    googleId: googleId.trim(),
    role: 'customer',
  });
}

export async function linkGoogleId(
  userId: string,
  googleId: string,
): Promise<UserRecord | null> {
  await connectDB();
  return UserModel.findByIdAndUpdate(
    userId,
    { $set: { googleId: googleId.trim() } },
    { returnDocument: 'after' },
  )
    .lean()
    .exec();
}

/**
 * Idempotente por email (mismo patrón que el seed del catálogo):
 * crea el admin o lo promueve/actualiza si ya existe.
 */
export async function upsertAdmin(email: string, passwordHash: string): Promise<void> {
  await connectDB();
  await UserModel.updateOne(
    { email: normalize(email) },
    { $set: { email: normalize(email), passwordHash, role: 'admin' } },
    { upsert: true },
  );
}
