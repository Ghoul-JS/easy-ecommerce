import { z } from 'zod';
import { isDuplicateKey } from '../../lib/mongo-errors';
import type { Role } from './model';
import { hashPassword, verifyPassword } from './password';
import * as repository from './repository';

export interface AuthUser {
  id: string;
  email: string;
  role: Role;
}

export type AuthResult = { ok: true; user: AuthUser } | { ok: false; error: string };

/** Validación compartida por registro y login (usada por los endpoints). */
export const credentialsSchema = z.object({
  email: z.email(),
  password: z.string().min(8),
});

/** Mensajes en español para los issues de credentialsSchema. */
export function credentialsError(issues: z.core.$ZodIssue[]): string {
  const onPassword = issues.some((issue) => issue.path[0] === 'password');
  return onPassword
    ? 'La contraseña debe tener al menos 8 caracteres'
    : 'Email inválido';
}

const GENERIC_LOGIN_ERROR = 'Email o contraseña incorrectos';

function toAuthUser(user: { _id: unknown; email: string; role: Role }): AuthUser {
  return { id: String(user._id), email: user.email, role: user.role };
}

export async function register(email: string, password: string): Promise<AuthResult> {
  const existing = await repository.findByEmail(email);
  if (existing) return { ok: false, error: 'El email ya está registrado' };

  const passwordHash = await hashPassword(password);
  try {
    const created = await repository.create(email, passwordHash);
    return { ok: true, user: toAuthUser(created) };
  } catch (error) {
    // Carrera entre dos registros simultáneos del mismo email (índice único).
    if (isDuplicateKey(error)) return { ok: false, error: 'El email ya está registrado' };
    throw error;
  }
}

// Hash descartable para igualar el tiempo de respuesta cuando el email no existe
// (evita enumerar usuarios midiendo la latencia del login).
let dummyHash: Promise<string> | undefined;

export async function login(email: string, password: string): Promise<AuthResult> {
  const user = await repository.findByEmail(email);
  if (!user || !user.passwordHash) {
    dummyHash ??= hashPassword('timing-equalizer-placeholder');
    await verifyPassword(password, await dummyHash);
    return { ok: false, error: GENERIC_LOGIN_ERROR };
  }

  const valid = await verifyPassword(password, user.passwordHash);
  if (!valid) return { ok: false, error: GENERIC_LOGIN_ERROR };

  return { ok: true, user: toAuthUser(user) };
}

export interface GoogleUserProfile {
  googleId: string;
  email: string;
  emailVerified: boolean;
}

const googleIdentitySchema = z.object({
  googleId: z.string().trim().min(1),
  email: z.string().trim().pipe(z.email()),
});

export async function loginOrRegisterWithGoogle(
  profile: GoogleUserProfile,
): Promise<AuthResult> {
  if (!profile.emailVerified) {
    return { ok: false, error: 'Tu cuenta de Google debe tener el email verificado' };
  }

  const parsed = googleIdentitySchema.safeParse({
    googleId: profile.googleId,
    email: profile.email,
  });
  if (!parsed.success) {
    return { ok: false, error: 'Los datos recibidos de Google no son válidos. Intentá de nuevo.' };
  }

  const { googleId, email } = parsed.data;

  // Paso 1: ya existe un usuario vinculado a este googleId.
  const byGoogleId = await repository.findByGoogleId(googleId);
  if (byGoogleId) {
    return { ok: true, user: toAuthUser(byGoogleId) };
  }

  // Paso 2: existe un usuario con el mismo email → vincular preservando rol y contraseña.
  const byEmail = await repository.findByEmail(email);
  if (byEmail) {
    if (byEmail.googleId && byEmail.googleId !== googleId) {
      return { ok: false, error: 'Este email ya está vinculado a otra cuenta de Google' };
    }
    const linked = await repository.linkGoogleId(String(byEmail._id), googleId);
    if (!linked) {
      return { ok: false, error: 'No pudimos vincular tu cuenta de Google. Intentá de nuevo.' };
    }
    return { ok: true, user: toAuthUser(linked) };
  }

  // Paso 3: usuario nuevo con Google (sin passwordHash).
  try {
    const created = await repository.createWithGoogle(email, googleId);
    return { ok: true, user: toAuthUser(created) };
  } catch (error) {
    // Carrera entre dos callbacks simultáneos (índice único en email o googleId).
    if (isDuplicateKey(error)) {
      const racedByGoogle = await repository.findByGoogleId(googleId);
      if (racedByGoogle) return { ok: true, user: toAuthUser(racedByGoogle) };

      const racedByEmail = await repository.findByEmail(email);
      if (racedByEmail) {
        if (racedByEmail.googleId && racedByEmail.googleId !== googleId) {
          return { ok: false, error: 'Este email ya está vinculado a otra cuenta de Google' };
        }
        const linked = await repository.linkGoogleId(String(racedByEmail._id), googleId);
        if (linked) return { ok: true, user: toAuthUser(linked) };
      }
      return { ok: false, error: 'No pudimos iniciar sesión con Google. Intentá de nuevo.' };
    }
    throw error;
  }
}
