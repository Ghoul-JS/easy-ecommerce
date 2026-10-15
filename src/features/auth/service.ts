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
  if (!user) {
    dummyHash ??= hashPassword('timing-equalizer-placeholder');
    await verifyPassword(password, await dummyHash);
    return { ok: false, error: GENERIC_LOGIN_ERROR };
  }

  const valid = await verifyPassword(password, user.passwordHash);
  if (!valid) return { ok: false, error: GENERIC_LOGIN_ERROR };

  return { ok: true, user: toAuthUser(user) };
}
