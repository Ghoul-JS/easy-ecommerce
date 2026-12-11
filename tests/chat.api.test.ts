import type { APIContext } from 'astro';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { describe, expect, it, vi } from 'vitest';
import Layout from '../src/layouts/Layout.astro';
import { POST } from '../src/pages/api/chat';

// Evitamos que el repositorio real intente abrir una conexión a MongoDB en el test unitario del endpoint.
vi.mock('../src/features/catalog/repository', () => ({
  findAll: vi.fn().mockResolvedValue([]),
}));

function makePostContext(rawBody: string, headers: Record<string, string> = {}): APIContext {
  const request = new Request('https://nomade.store/api/chat', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...headers,
    },
    body: rawBody,
  });

  return {
    request,
    locals: {},
    clientAddress: '127.0.0.1',
  } as unknown as APIContext;
}

describe('POST /api/chat route handler', () => {
  it('returns 400 JSON error on invalid JSON body', async () => {
    const response = await POST(makePostContext('{not-valid-json'));

    expect(response.status).toBe(400);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    const data = (await response.json()) as { error?: string };
    expect(typeof data.error).toBe('string');
    expect(data.error!.length).toBeGreaterThan(0);
  });

  it('returns 400 JSON error on empty payload or message exceeding 500 characters', async () => {
    const emptyRes = await POST(makePostContext(JSON.stringify({})));
    expect(emptyRes.status).toBe(400);
    expect(emptyRes.headers.get('Cache-Control')).toBe('no-store');
    const emptyData = (await emptyRes.json()) as { error?: string };
    expect(typeof emptyData.error).toBe('string');

    const tooLongRes = await POST(
      makePostContext(JSON.stringify({ message: 'a'.repeat(501) })),
    );
    expect(tooLongRes.status).toBe(400);
    expect(tooLongRes.headers.get('Cache-Control')).toBe('no-store');
    const tooLongData = (await tooLongRes.json()) as { error?: string };
    expect(typeof tooLongData.error).toBe('string');
  });

  it('returns 200 with Cache-Control: no-store and source: faq for valid chipId envios', async () => {
    const response = await POST(
      makePostContext(JSON.stringify({ chipId: 'envios' })),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    const data = (await response.json()) as {
      answer: string;
      source: string;
      products: unknown[];
      suggestedChips: Array<{ id: string }>;
    };
    expect(data.source).toBe('faq');
    expect(data.answer).toContain('10.000');
    expect(data.answer).toContain('COP');
    expect(Array.isArray(data.suggestedChips)).toBe(true);
    expect(data.suggestedChips.length).toBeGreaterThan(0);
  });
});

describe('ChatWidget integration in Layout.astro', () => {
  it('renders data-chat-widget, panel, and initial FAQ chips on storefront routes', async () => {
    const container = await AstroContainer.create();
    const html = await container.renderToString(Layout, {
      props: { title: 'NÓMADE — Tienda' },
      request: new Request('https://nomade.store/'),
    });

    expect(html).toContain('data-chat-widget');
    expect(html).toContain('id="nomade-chat-panel"');
    expect(html).toContain('Envíos y costos');
    expect(html).toContain('Medios de pago');
    expect(html).toContain('Cambios y devoluciones');
  });

  it('does NOT render data-chat-widget on /admin routes', async () => {
    const container = await AstroContainer.create();
    const html = await container.renderToString(Layout, {
      props: { title: 'Panel Admin' },
      request: new Request('https://nomade.store/admin'),
    });

    expect(html).not.toContain('data-chat-widget');
    expect(html).not.toContain('id="nomade-chat-panel"');
  });
});
