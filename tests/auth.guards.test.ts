import { describe, expect, it } from 'vitest';
import { requireAdmin, requireUser } from '../src/features/auth/guards';
import type { AuthUser } from '../src/features/auth/service';

const customer: AuthUser = { id: '1', email: 'ana@test.co', role: 'customer' };
const admin: AuthUser = { id: '2', email: 'admin@test.co', role: 'admin' };

describe('requireUser', () => {
  it('allows a logged-in user', () => {
    expect(requireUser(customer)).toEqual({ ok: true });
  });

  it('redirects anonymous visitors to /login', () => {
    expect(requireUser(null)).toEqual({ ok: false, redirectTo: '/login' });
  });

  it('redirects when middleware never ran (undefined)', () => {
    expect(requireUser(undefined)).toEqual({ ok: false, redirectTo: '/login' });
  });
});

describe('requireAdmin', () => {
  it('allows an admin', () => {
    expect(requireAdmin(admin)).toEqual({ ok: true });
  });

  it('redirects anonymous visitors to /login', () => {
    expect(requireAdmin(null)).toEqual({ ok: false, redirectTo: '/login' });
  });

  it('redirects a customer to home (sin ver contenido admin)', () => {
    expect(requireAdmin(customer)).toEqual({ ok: false, redirectTo: '/' });
  });
});
