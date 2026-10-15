import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { describe, expect, it } from 'vitest';
import Header from '../src/components/Header.astro';
import type { AuthUser } from '../src/features/auth/service';

const customer: AuthUser = { id: '1', email: 'ana@test.co', role: 'customer' };
const admin: AuthUser = { id: '2', email: 'jefe@test.co', role: 'admin' };

async function renderHeader(user: AuthUser | null): Promise<string> {
  const container = await AstroContainer.create();
  return container.renderToString(Header, { props: { user } });
}

describe('header', () => {
  it('shows login/register links when there is no session', async () => {
    const html = await renderHeader(null);
    expect(html).toContain('/login');
    expect(html).toContain('/registro');
    expect(html).not.toContain('Cerrar sesión');
    expect(html).not.toContain('/admin');
  });

  it('shows the email and the logout link for a logged-in user', async () => {
    const html = await renderHeader(customer);
    expect(html).toContain('ana@test.co');
    expect(html).toContain('Cerrar sesión');
    expect(html).toContain('/api/auth/logout');
    expect(html).not.toContain('/registro');
  });

  it('shows the admin link only for admins', async () => {
    expect(await renderHeader(customer)).not.toContain('href="/admin"');
    expect(await renderHeader(admin)).toContain('href="/admin"');
  });
});
