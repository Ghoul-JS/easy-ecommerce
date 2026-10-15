import type { AuthUser } from './service';

export type GuardResult = { ok: true } | { ok: false; redirectTo: string };

/**
 * Helpers puros (sin contexto Astro) para que las páginas decidan
 * con una línea: `if (!guard.ok) return Astro.redirect(guard.redirectTo)`.
 */
export function requireUser(user: AuthUser | null | undefined): GuardResult {
  return user ? { ok: true } : { ok: false, redirectTo: '/login' };
}

export function requireAdmin(user: AuthUser | null | undefined): GuardResult {
  if (!user) return { ok: false, redirectTo: '/login' };
  return user.role === 'admin' ? { ok: true } : { ok: false, redirectTo: '/' };
}
