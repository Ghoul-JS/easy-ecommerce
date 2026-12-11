import { describe, expect, it, vi } from 'vitest';
import { FAQ_CHIPS } from '../src/features/chat/policies';
import type {
  ChatCatalogReader,
  ChatLLMGenerateInput,
  ChatLLMProvider,
  ChatProductSummary,
  ChatRateLimiter,
} from '../src/features/chat/ports';
import { createChatRateLimiter } from '../src/features/chat/rate-limiter';
import { createChatService } from '../src/features/chat/service';

const SAMPLE_CATALOG: ChatProductSummary[] = [
  {
    slug: 'remera-basica-blanca',
    name: 'Remera Básica Blanca',
    description: 'Algodón peinado 100% de corte regular, suave y respirable.',
    price: 45_000,
    stock: 8,
    image: '/images/remera-blanca.jpg',
  },
  {
    slug: 'buzo-hoodie-grafito',
    name: 'Buzo Hoodie Grafito',
    description: 'Frisa pesada de algodón orgánico con capucha forrada.',
    price: 145_000,
    stock: 4,
    image: '/images/buzo-hoodie.jpg',
  },
  {
    slug: 'gorra-minimal-negra',
    name: 'Gorra Minimal Negra',
    description: 'Algodón twill estructurado con hebilla metálica regulable.',
    price: 55_000,
    stock: 6,
    image: '/images/gorra-negra.jpg',
  },
  {
    slug: 'campera-rompeviento',
    name: 'Campera Rompeviento',
    description: 'Tela técnica repelente al agua, liviana y plegable.',
    price: 189_000,
    stock: 0,
    image: '/images/campera.jpg',
  },
];

function createMocks(overrides?: {
  products?: ChatProductSummary[];
  listProducts?: () => Promise<ChatProductSummary[]>;
  llmConfigured?: boolean;
  llmReply?: (input: ChatLLMGenerateInput) => Promise<string>;
  rateLimiter?: ChatRateLimiter;
}) {
  const listProducts = vi.fn(
    overrides?.listProducts ?? (async () => overrides?.products ?? SAMPLE_CATALOG),
  );
  const catalog: ChatCatalogReader = { listProducts };

  const isConfigured = vi.fn(() => overrides?.llmConfigured ?? true);
  const generateReply = vi.fn(
    overrides?.llmReply ??
      (async () =>
        'Te recomiendo la Remera Básica Blanca o la Gorra Minimal Negra, ambas están por debajo de $90.000 COP.'),
  );
  const llm: ChatLLMProvider = { isConfigured, generateReply };

  const checkRateLimit = vi.fn(async () => ({ allowed: true, remaining: 9 }));
  const rateLimiter: ChatRateLimiter = overrides?.rateLimiter ?? {
    check: checkRateLimit,
  };

  const service = createChatService({ catalog, llm, rateLimiter });

  return {
    service,
    listProducts,
    isConfigured,
    generateReply,
    checkRateLimit,
  };
}

describe('chatService — FAQ chips ($0 deterministic path)', () => {
  it('resolves all 6 FAQ_CHIPS deterministically without calling LLM or rateLimiter', async () => {
    const { service, generateReply, checkRateLimit } = createMocks();

    for (const chip of FAQ_CHIPS) {
      const result = await service.reply({
        chipId: chip.id,
        clientKey: 'ip:203.0.113.10',
      });

      expect(result.status).toBe(200);
      expect(result.body.answer.trim().length).toBeGreaterThan(0);
      expect(result.body.source).toBe(chip.id === 'productos' ? 'catalog' : 'faq');
      expect(result.body.suggestedChips.length).toBeGreaterThan(0);
    }

    expect(generateReply).not.toHaveBeenCalled();
    expect(checkRateLimit).not.toHaveBeenCalled();
  });

  it('returns accurate policy content for envios, pagos, devoluciones, and live in-stock cards for productos', async () => {
    const { service, generateReply, checkRateLimit } = createMocks();

    const envios = await service.reply({ chipId: 'envios', clientKey: 'ip:1.1.1.1' });
    expect(envios.status).toBe(200);
    expect(envios.body.source).toBe('faq');
    expect(envios.body.answer).toContain('10.000');
    expect(envios.body.answer).toContain('COP');

    const pagos = await service.reply({ chipId: 'pagos', clientKey: 'ip:1.1.1.1' });
    expect(pagos.status).toBe(200);
    expect(pagos.body.source).toBe('faq');
    expect(pagos.body.answer).toContain('Wompi');
    expect(pagos.body.answer).toContain('Nequi');
    expect(pagos.body.answer).toContain('Bancolombia');
    expect(pagos.body.answer).toContain('PSE');

    const devoluciones = await service.reply({
      chipId: 'devoluciones',
      clientKey: 'ip:1.1.1.1',
    });
    expect(devoluciones.status).toBe(200);
    expect(devoluciones.body.source).toBe('faq');
    expect(devoluciones.body.answer).toContain('30 días');
    expect(devoluciones.body.answer).toContain('hola@nomade.store');

    const productos = await service.reply({
      chipId: 'productos',
      clientKey: 'ip:1.1.1.1',
    });
    expect(productos.status).toBe(200);
    expect(productos.body.source).toBe('catalog');
    expect(productos.body.products).toHaveLength(3);
    expect(productos.body.products.every((p) => p.inStock && p.stock > 0)).toBe(true);
    expect(productos.body.products.map((p) => p.slug)).not.toContain(
      'campera-rompeviento',
    );
    expect(productos.body.products[0]?.url).toMatch(/^\/productos\//);

    expect(generateReply).not.toHaveBeenCalled();
    expect(checkRateLimit).not.toHaveBeenCalled();
  });
});

describe('chatService — deterministic free-text FAQ & live catalog matcher ($0 path)', () => {
  it('answers accent-insensitive FAQ questions deterministically without invoking LLM', async () => {
    const { service, generateReply, checkRateLimit } = createMocks();

    const shipping = await service.reply({
      message: 'Cuanto sale el envio?',
      clientKey: 'ip:10.0.0.1',
    });
    expect(shipping.status).toBe(200);
    expect(shipping.body.source).toBe('faq');
    expect(shipping.body.answer).toContain('10.000');

    const payment = await service.reply({
      message: 'Aceptan Nequi?',
      clientKey: 'ip:10.0.0.1',
    });
    expect(payment.status).toBe(200);
    expect(payment.body.source).toBe('faq');
    expect(payment.body.answer).toContain('Wompi');

    const returns = await service.reply({
      message: 'Como hago un cambio o devolucion?',
      clientKey: 'ip:10.0.0.1',
    });
    expect(returns.status).toBe(200);
    expect(returns.body.source).toBe('faq');
    expect(returns.body.answer).toContain('30 días');

    expect(generateReply).not.toHaveBeenCalled();
    expect(checkRateLimit).not.toHaveBeenCalled();
  });

  it('answers direct product stock/price queries from live catalog without calling LLM', async () => {
    const { service, generateReply, checkRateLimit } = createMocks();

    const remera = await service.reply({
      message: 'Tenes stock de remera blanca?',
      clientKey: 'ip:10.0.0.2',
    });
    expect(remera.status).toBe(200);
    expect(remera.body.source).toBe('catalog');
    expect(remera.body.answer).toContain('Remera Básica Blanca');
    expect(remera.body.answer).toContain('45.000');
    expect(remera.body.answer).toContain('8 unidades disponibles');
    expect(remera.body.products).toHaveLength(1);
    expect(remera.body.products[0]).toMatchObject({
      slug: 'remera-basica-blanca',
      price: 45_000,
      stock: 8,
      inStock: true,
      url: '/productos/remera-basica-blanca',
    });

    const buzo = await service.reply({
      message: 'Cuanto cuesta el buzo hoodie?',
      clientKey: 'ip:10.0.0.2',
    });
    expect(buzo.status).toBe(200);
    expect(buzo.body.source).toBe('catalog');
    expect(buzo.body.answer).toContain('Buzo Hoodie Grafito');
    expect(buzo.body.answer).toContain('145.000');
    expect(buzo.body.products[0]?.slug).toBe('buzo-hoodie-grafito');

    expect(generateReply).not.toHaveBeenCalled();
    expect(checkRateLimit).not.toHaveBeenCalled();
  });

  it('honestly reports sin stock for an out-of-stock product query', async () => {
    const { service, generateReply, checkRateLimit } = createMocks();

    const result = await service.reply({
      message: 'Tenes stock de campera rompeviento?',
      clientKey: 'ip:10.0.0.3',
    });

    expect(result.status).toBe(200);
    expect(result.body.source).toBe('catalog');
    expect(result.body.answer).toMatch(/sin stock/i);
    expect(result.body.products).toHaveLength(1);
    expect(result.body.products[0]).toMatchObject({
      slug: 'campera-rompeviento',
      stock: 0,
      inStock: false,
    });
    expect(generateReply).not.toHaveBeenCalled();
    expect(checkRateLimit).not.toHaveBeenCalled();
  });
});

describe('chatService — open-ended queries → Gemini LLM path', () => {
  it('checks rate limit, sends grounded system prompt + history to LLM, and attaches mentioned product cards', async () => {
    const { service, generateReply, checkRateLimit } = createMocks({
      llmReply: async () =>
        'Por menos de $90.000 COP te recomiendo la Remera Básica Blanca ($45.000 COP) o la Gorra Minimal Negra ($55.000 COP).',
    });

    const history = [
      { role: 'user' as const, content: 'Hola, busco un regalo urbano' },
      { role: 'assistant' as const, content: '¡Hola! Decime tu presupuesto y te ayudo.' },
    ];

    const result = await service.reply({
      message: 'Qué me recomendás para regalar por menos de 90 mil?',
      history,
      clientKey: 'user:cust-42',
    });

    expect(checkRateLimit).toHaveBeenCalledTimes(1);
    expect(checkRateLimit).toHaveBeenCalledWith('user:cust-42');
    expect(generateReply).toHaveBeenCalledTimes(1);

    const llmInput = generateReply.mock.calls[0]![0];
    // Grounded system prompt includes official policies and live catalog snapshot.
    expect(llmInput.system).toContain('NÓMADE');
    expect(llmInput.system).toContain('10.000');
    expect(llmInput.system).toContain('Wompi');
    expect(llmInput.system).toContain('30 días');
    expect(llmInput.system).toContain('hola@nomade.store');
    expect(llmInput.system).toContain('Remera Básica Blanca');
    expect(llmInput.system).toContain('Gorra Minimal Negra');
    expect(llmInput.system).toContain('Sin stock');

    // Preserves recent conversation history followed by the new user message.
    expect(llmInput.messages).toEqual([
      ...history,
      {
        role: 'user',
        content: 'Qué me recomendás para regalar por menos de 90 mil?',
      },
    ]);

    expect(result.status).toBe(200);
    expect(result.body.source).toBe('llm');
    expect(result.body.answer).toContain('Remera Básica Blanca');
    expect(result.body.products.map((p) => p.slug)).toEqual(
      expect.arrayContaining(['remera-basica-blanca', 'gorra-minimal-negra']),
    );
  });
});

describe('chatService — rate limiting', () => {
  it('blocks LLM queries with 429 after limit while FAQ chips for the same client STILL return 200', async () => {
    let fakeNow = 1_700_000_000_000;
    const rateLimiter = createChatRateLimiter({
      limit: 2,
      windowSeconds: 600,
      useMemoryOnly: true,
      now: () => fakeNow,
    });

    const { service, generateReply } = createMocks({ rateLimiter });
    const clientKey = 'ip:198.51.100.7';
    const openQuestion = 'Qué me recomendás para regalar por menos de 90 mil?';

    const first = await service.reply({ message: openQuestion, clientKey });
    const second = await service.reply({ message: openQuestion, clientKey });
    const third = await service.reply({ message: openQuestion, clientKey });

    expect(first.status).toBe(200);
    expect(first.body.source).toBe('llm');
    expect(second.status).toBe(200);
    expect(second.body.source).toBe('llm');

    expect(third.status).toBe(429);
    expect(third.body.rateLimited).toBe(true);
    expect(third.body.source).toBe('fallback');
    expect(third.retryAfterSeconds).toBeGreaterThan(0);
    expect(generateReply).toHaveBeenCalledTimes(2);

    // Clicking an FAQ chip from the SAME rate-limited client still succeeds at $0.
    const chipAfterLimit = await service.reply({ chipId: 'envios', clientKey });
    expect(chipAfterLimit.status).toBe(200);
    expect(chipAfterLimit.body.source).toBe('faq');
    expect(chipAfterLimit.body.rateLimited).toBeUndefined();
    expect(generateReply).toHaveBeenCalledTimes(2);

    // Once the fixed window expires, LLM queries work again.
    fakeNow += 601_000;
    const afterWindow = await service.reply({ message: openQuestion, clientKey });
    expect(afterWindow.status).toBe(200);
    expect(afterWindow.body.source).toBe('llm');
  });
});

describe('chatService — graceful fallbacks & resilience', () => {
  it('returns 200 graceful fallback with suggested chips and contact email when LLM is not configured', async () => {
    const { service, generateReply } = createMocks({ llmConfigured: false });

    const result = await service.reply({
      message: 'Qué me recomendás para regalar por menos de 90 mil?',
      clientKey: 'ip:203.0.113.20',
    });

    expect(result.status).toBe(200);
    expect(result.body.source).toBe('fallback');
    expect(result.body.answer).toContain('hola@nomade.store');
    expect(result.body.suggestedChips.length).toBeGreaterThan(0);
    expect(generateReply).not.toHaveBeenCalled();
  });

  it('returns 200 fallback and never leaks internal error details when LLM rejects', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const { service } = createMocks({
        llmReply: async () => {
          throw new Error('Gemini 500 upstream secret-internal-token-xyz');
        },
      });

      const result = await service.reply({
        message: 'Qué outfit me recomendás para viajar?',
        clientKey: 'ip:203.0.113.21',
      });

      expect(result.status).toBe(200);
      expect(result.body.source).toBe('fallback');
      expect(result.body.answer).toContain('hola@nomade.store');
      expect(result.body.answer).not.toContain('secret-internal-token-xyz');
      expect(result.body.answer).not.toContain('Gemini 500');
      expect(result.body.suggestedChips.length).toBeGreaterThan(0);
    } finally {
      warnSpy.mockRestore();
    }
  });

  it('keeps FAQ chips working with 200 even when live catalog lookup rejects', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const { service, generateReply } = createMocks({
        listProducts: async () => {
          throw new Error('MongoServerSelectionError: transient timeout');
        },
      });

      const result = await service.reply({
        chipId: 'envios',
        clientKey: 'ip:203.0.113.22',
      });

      expect(result.status).toBe(200);
      expect(result.body.source).toBe('faq');
      expect(result.body.answer).toContain('10.000');
      expect(generateReply).not.toHaveBeenCalled();
    } finally {
      warnSpy.mockRestore();
    }
  });
});
