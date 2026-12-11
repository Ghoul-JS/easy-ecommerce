import mongoose, { Schema, type Model } from 'mongoose';

export type Role = 'customer' | 'admin';

export interface User {
  email: string;
  passwordHash?: string;
  googleId?: string;
  role: Role;
}

const userSchema = new Schema<User>(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: {
      type: String,
      required: function (this: User) {
        return !this.googleId;
      },
      select: false,
    },
    googleId: { type: String, unique: true, sparse: true, trim: true },
    role: { type: String, enum: ['customer', 'admin'], default: 'customer' },
  },
  {
    // Nunca exponer el hash por la API aunque el doc hidratado tenga el campo.
    toJSON: {
      transform: (_doc, ret) => {
        delete (ret as Record<string, unknown>).passwordHash;
        return ret;
      },
    },
  },
);

// Reuse the model across HMR reloads to avoid OverwriteModelError.
export const UserModel: Model<User> =
  (mongoose.models.User as Model<User>) ?? mongoose.model<User>('User', userSchema);
