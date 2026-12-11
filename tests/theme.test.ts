import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { describe, expect, it } from 'vitest';
import Header from '../src/components/Header.astro';
import Layout from '../src/layouts/Layout.astro';

describe('editorial dark mode', () => {
  it('renders accessible desktop and mobile theme toggles in Header with sun/moon slots', async () => {
    const container = await AstroContainer.create();
    const html = await container.renderToString(Header, { props: { user: null } });

    const toggles = html.match(/data-theme-toggle/g) ?? [];
    expect(toggles.length).toBe(2);

    const sunSlots = html.match(/data-icon-sun/g) ?? [];
    const moonSlots = html.match(/data-icon-moon/g) ?? [];
    expect(sunSlots.length).toBe(2);
    expect(moonSlots.length).toBe(2);

    expect(html).toContain('aria-label="Cambiar tema de color"');
    expect(html).toContain('aria-pressed="false"');
    expect(html).toContain('title="Cambiar a modo oscuro"');
  });

  it('renders theme-color meta, anti-FOUC inline script, and semantic banner tokens in Layout', async () => {
    const container = await AstroContainer.create();
    const html = await container.renderToString(Layout, {
      props: { title: 'Prueba de tema' },
    });

    expect(html).toContain('<meta name="theme-color" content="#faf9f7" data-theme-color');
    expect(html).toContain("const STORAGE_KEY = 'nomade-theme'");
    expect(html).toContain('Cambiar a modo claro');
    expect(html).toContain('Cambiar a modo oscuro');
    expect(html).toContain('bg-banner-bg');
    expect(html).toContain('text-banner-ink');
    expect(html).not.toMatch(/class="[^"]*bg-ink[^"]*text-canvas[^"]*"/);
  });

  it('defines Tailwind v4 dark variant, obsidian palette tokens, color-scheme, and dynamic focus ring in global.css', () => {
    const css = readFileSync(resolve(process.cwd(), 'src/styles/global.css'), 'utf8');

    expect(css).toContain(
      '@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));',
    );
    expect(css).toContain(':root[data-theme="dark"]');
    expect(css).toContain('color-scheme: dark;');
    expect(css).toContain('--focus-ring: 2px solid var(--color-ink);');
    expect(css).not.toContain('--focus-ring: 2px solid #181715;');
    expect(css).toContain('--backdrop-scrim:');
    expect(css).toContain('var(--backdrop-scrim)');
  });
});
