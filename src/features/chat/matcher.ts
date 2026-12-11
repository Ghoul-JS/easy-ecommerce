import { formatCOP } from '../../lib/format';
import { FAQ_CHIPS, getChipsByIds, STORE_POLICIES } from './policies';
import type { ChatProductSummary } from './ports';
import type { ChatChipId, ChatProductCard, ChatResponse } from './schemas';

const MAX_CATALOG_CHIP_CARDS = 6;
const MAX_DETERMINISTIC_MESSAGE_LENGTH = 140;

const STOPWORDS = new Set([
  'a',
  'al',
  'algo',
  'algun',
  'alguna',
  'algunas',
  'alguno',
  'algunos',
  'alla',
  'ante',
  'aqui',
  'asi',
  'buen',
  'buena',
  'buenas',
  'buenos',
  'como',
  'comprar',
  'con',
  'cual',
  'cuales',
  'cuando',
  'cuanto',
  'cuanta',
  'cuantos',
  'cuesta',
  'cuestan',
  'de',
  'del',
  'desde',
  'detalles',
  'dia',
  'dias',
  'disponibilidad',
  'disponible',
  'disponibles',
  'donde',
  'el',
  'ella',
  'en',
  'esa',
  'ese',
  'eso',
  'esta',
  'estan',
  'este',
  'esto',
  'favor',
  'gracias',
  'hacer',
  'hasta',
  'hay',
  'hola',
  'info',
  'informacion',
  'la',
  'las',
  'le',
  'les',
  'lo',
  'los',
  'mas',
  'me',
  'mi',
  'mis',
  'mucho',
  'muy',
  'necesito',
  'ni',
  'no',
  'nomade',
  'nos',
  'o',
  'para',
  'pero',
  'por',
  'precio',
  'precios',
  'prenda',
  'prendas',
  'producto',
  'productos',
  'puedo',
  'que',
  'queda',
  'quedan',
  'quiero',
  'ropa',
  'saber',
  'sale',
  'salen',
  'se',
  'si',
  'sin',
  'sobre',
  'solo',
  'son',
  'stock',
  'su',
  'sus',
  'talle',
  'talles',
  'talla',
  'tallas',
  'tambien',
  'te',
  'tenes',
  'tengo',
  'tienda',
  'tiene',
  'tienen',
  'todo',
  'todos',
  'tu',
  'tus',
  'un',
  'una',
  'unas',
  'uno',
  'unos',
  'vale',
  'valen',
  'ver',
  'y',
  'ya',
  'yo',
]);

const OPEN_ENDED_PATTERNS: readonly RegExp[] = [
  /\brecomend/,
  /\bsuger/,
  /\bregal/,
  /\bcombin/,
  /\boutfit\b/,
  /\blook\b/,
  /\bmejor(?:es)?\b/,
  /\bpeor(?:es)?\b/,
  /\bdiferencia/,
  /\bcompar/,
  /\bdebajo de\b/,
  /\bmenos de\b/,
  /\bmas barato/,
  /\bmas economic/,
  /\bmas caro/,
  /\bpresupuesto\b/,
  /\bconviene\b/,
  /\bque me pongo\b/,
  /\bpara (?:el )?(?:frio|calor|verano|invierno|lluvia|oficina|salir|entrenar|viajar)\b/,
  /\bayudame a elegir\b/,
  /\belegir entre\b/,
  /\bque opinas\b/,
];

const PRODUCT_INTENT_PATTERN =
  /\b(precio|precios|cuanto sale|cuanto salen|cuanto cuesta|cuanto cuestan|vale|valen|stock|disponible|disponibles|disponibilidad|tienen|tenes|hay|queda|quedan|talle|talles|talla|tallas|info|detalles|ver|busco|quiero)\b/;

const FAQ_INTENT_PATTERNS: ReadonlyArray<{
  chipId: ChatChipId;
  pattern: RegExp;
}> = [
  {
    chipId: 'envios',
    pattern:
      /\b(envio|envios|envian|enviar|despacho|despachos|despachan|entrega|entregas|domicilio|shipping|flete|costo de envio)\b/,
  },
  {
    chipId: 'pagos',
    pattern:
      /\b(pago|pagos|pagar|wompi|nequi|bancolombia|pse|tarjeta|tarjetas|credito|debito|cuotas|efectivo|contraentrega|transferencia|medios de pago|metodos de pago)\b/,
  },
  {
    chipId: 'devoluciones',
    pattern:
      /\b(devolucion|devoluciones|devolver|cambio|cambios|cambiar|reembolso|reembolsos|garantia|arrepentimiento)\b/,
  },
  {
    chipId: 'pedidos',
    pattern:
      /\b(mi pedido|mis pedidos|mi orden|mis ordenes|seguimiento|rastrear|tracking|estado de mi|estado del pedido|orden pendiente|expira|expiran|vence|vencen|cuenta\/ordenes)\b/,
  },
  {
    chipId: 'contacto',
    pattern:
      /\b(contacto|contactar|soporte|correo|email|e mail|mail|whatsapp|telefono|hablar con|atencion al cliente|ayuda humana)\b/,
  },
  {
    chipId: 'productos',
    pattern:
      /\b(ver catalogo|mostrar catalogo|catalogo|que productos tienen|que productos hay|que venden|que ropa tienen|lista de productos|productos disponibles|todo el catalogo)\b/,
  },
];

export function normalizeText(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s/]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenizeMeaningful(normalized: string): string[] {
  return normalized
    .replace(/\//g, ' ')
    .split(' ')
    .filter((token) => token.length >= 2 && !STOPWORDS.has(token));
}

function tokensMatch(queryToken: string, targetToken: string): boolean {
  if (queryToken === targetToken) return true;
  if (queryToken.length < 4 || targetToken.length < 4) return false;
  return (
    queryToken === `${targetToken}s` ||
    targetToken === `${queryToken}s` ||
    queryToken === `${targetToken}es` ||
    targetToken === `${queryToken}es`
  );
}

export function toProductCard(product: ChatProductSummary): ChatProductCard {
  return {
    slug: product.slug,
    name: product.name,
    price: product.price,
    formattedPrice: `${formatCOP(product.price)} COP`,
    stock: product.stock,
    inStock: product.stock > 0,
    image: product.image,
    url: `/productos/${product.slug}`,
  };
}

interface ScoredProduct {
  product: ChatProductSummary;
  score: number;
  nameScore: number;
}

function scoreProducts(
  text: string,
  products: readonly ChatProductSummary[],
): ScoredProduct[] {
  const normalized = normalizeText(text);
  if (!normalized || products.length === 0) return [];

  const queryTokens = tokenizeMeaningful(normalized);
  const scored: ScoredProduct[] = [];

  for (const product of products) {
    const normName = normalizeText(product.name);
    const normSlug = normalizeText(product.slug.replace(/-/g, ' '));
    const normDesc = normalizeText(product.description);

    let nameScore = 0;
    let descScore = 0;

    if (normName.length >= 4 && normalized.includes(normName)) {
      nameScore += 10;
    } else if (normSlug.length >= 4 && normalized.includes(normSlug)) {
      nameScore += 10;
    }

    const nameTokens = tokenizeMeaningful(`${normName} ${normSlug}`);
    const descTokens = tokenizeMeaningful(normDesc);

    for (const qToken of queryTokens) {
      if (nameTokens.some((nToken) => tokensMatch(qToken, nToken))) {
        nameScore += 4;
      } else if (
        qToken.length >= 4 &&
        descTokens.some((dToken) => tokensMatch(qToken, dToken))
      ) {
        descScore += 1;
      }
    }

    const score = nameScore + descScore;
    if (score > 0) {
      scored.push({ product, score, nameScore });
    }
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (b.nameScore !== a.nameScore) return b.nameScore - a.nameScore;
    if (b.product.stock > 0 !== a.product.stock > 0) {
      return b.product.stock > 0 ? 1 : -1;
    }
    return a.product.name.localeCompare(b.product.name, 'es');
  });

  return scored;
}

/**
 * Busca productos del catálogo que coincidan con un texto libre (consulta del usuario
 * o respuesta del LLM). `minNameScore` permite exigir coincidencia directa en nombre/slug.
 */
export function findMatchingProducts(
  text: string,
  products: readonly ChatProductSummary[],
  limit = 3,
  minNameScore = 4,
): ChatProductSummary[] {
  return scoreProducts(text, products)
    .filter((entry) => entry.nameScore >= minNameScore)
    .slice(0, limit)
    .map((entry) => entry.product);
}

/**
 * Extrae productos relevantes mencionados en la respuesta del LLM (y como respaldo en
 * la consulta del usuario) para adjuntar tarjetas clickeables al widget.
 */
export function findMentionedProducts(
  reply: string,
  userMessage: string,
  products: readonly ChatProductSummary[],
  limit = 3,
): ChatProductSummary[] {
  const seen = new Set<string>();
  const results: ChatProductSummary[] = [];

  for (const product of findMatchingProducts(reply, products, limit, 4)) {
    if (!seen.has(product.slug)) {
      seen.add(product.slug);
      results.push(product);
    }
  }

  if (results.length < limit) {
    for (const product of findMatchingProducts(
      userMessage,
      products,
      limit - results.length,
      4,
    )) {
      if (!seen.has(product.slug)) {
        seen.add(product.slug);
        results.push(product);
      }
    }
  }

  return results.slice(0, limit);
}

export function answerChip(
  chipId: ChatChipId,
  products: readonly ChatProductSummary[],
): ChatResponse {
  switch (chipId) {
    case 'envios':
      return {
        answer: STORE_POLICIES.shipping.summary,
        source: 'faq',
        products: [],
        suggestedChips: getChipsByIds(['pagos', 'productos', 'pedidos']),
      };

    case 'pagos':
      return {
        answer: STORE_POLICIES.payments.summary,
        source: 'faq',
        products: [],
        suggestedChips: getChipsByIds(['envios', 'pedidos', 'devoluciones']),
      };

    case 'devoluciones':
      return {
        answer: STORE_POLICIES.returns.summary,
        source: 'faq',
        products: [],
        suggestedChips: getChipsByIds(['pedidos', 'contacto', 'envios']),
      };

    case 'pedidos':
      return {
        answer: STORE_POLICIES.orders.summary,
        source: 'faq',
        products: [],
        suggestedChips: getChipsByIds(['pagos', 'devoluciones', 'contacto']),
      };

    case 'contacto':
      return {
        answer: STORE_POLICIES.contact.summary,
        source: 'faq',
        products: [],
        suggestedChips: getChipsByIds(['devoluciones', 'pedidos', 'envios']),
      };

    case 'productos': {
      const inStock = products.filter((p) => p.stock > 0);
      if (inStock.length === 0) {
        return {
          answer:
            'En este momento no tengo productos con stock disponible para mostrarte acá. ' +
            `Podés revisar la portada de ${STORE_POLICIES.brandName} o escribirnos a ${STORE_POLICIES.contactEmail} para consultar próximos ingresos.`,
          source: 'catalog',
          products: [],
          suggestedChips: getChipsByIds(['envios', 'pagos', 'contacto']),
        };
      }

      const shown = inStock.slice(0, MAX_CATALOG_CHIP_CARDS);
      const minPrice = Math.min(...inStock.map((p) => p.price));
      const maxPrice = Math.max(...inStock.map((p) => p.price));
      const priceRange =
        minPrice === maxPrice
          ? `${formatCOP(minPrice)} COP`
          : `entre ${formatCOP(minPrice)} COP y ${formatCOP(maxPrice)} COP`;

      const plural = inStock.length === 1 ? 'producto disponible' : 'productos disponibles';
      const extraNote =
        inStock.length > shown.length
          ? ` Acá tenés los primeros ${shown.length} con enlace directo:`
          : ' Te dejo el detalle con enlace directo:';

      return {
        answer: `Ahora mismo tenemos ${inStock.length} ${plural} en stock (${priceRange}).${extraNote}`,
        source: 'catalog',
        products: shown.map(toProductCard),
        suggestedChips: getChipsByIds(['envios', 'pagos', 'devoluciones']),
      };
    }
  }
}

function formatCatalogAnswer(matched: readonly ChatProductSummary[]): string {
  if (matched.length === 1) {
    const item = matched[0]!;
    const stockText =
      item.stock > 0
        ? `Tenemos ${item.stock} ${item.stock === 1 ? 'unidad disponible' : 'unidades disponibles'} en stock.`
        : 'Por el momento está sin stock.';
    const descSnippet = item.description.trim();
    return `${item.name} cuesta ${formatCOP(item.price)} COP. ${stockText}${descSnippet ? ` ${descSnippet}` : ''}`;
  }

  const lines = matched.map((item) => {
    const stockText =
      item.stock > 0 ? `${item.stock} en stock` : 'sin stock';
    return `• ${item.name}: ${formatCOP(item.price)} COP (${stockText})`;
  });

  return `Encontré estas opciones en el catálogo de ${STORE_POLICIES.brandName}:\n${lines.join('\n')}`;
}

/**
 * Motor determinista ($0, instantáneo) para consultas directas de FAQ y búsquedas
 * puntuales de precio/stock en MongoDB. Devuelve `null` ante preguntas abiertas,
 * comparativas, multi-tema o de recomendación para que las resuelva el LLM.
 */
export function matchDeterministicFaq(
  message: string,
  products: readonly ChatProductSummary[],
): ChatResponse | null {
  const normalized = normalizeText(message);
  if (!normalized) return null;

  if (normalized.length > MAX_DETERMINISTIC_MESSAGE_LENGTH) {
    return null;
  }

  if (OPEN_ENDED_PATTERNS.some((pattern) => pattern.test(normalized))) {
    return null;
  }

  const matchedIntents = FAQ_INTENT_PATTERNS.filter(({ pattern }) =>
    pattern.test(normalized),
  ).map(({ chipId }) => chipId);

  const matchedProducts = findMatchingProducts(message, products, 3, 4);

  // Preguntas multi-tema (ej. envío + devoluciones, o producto + envío) van al LLM
  // para responder todo de forma coherente en un solo mensaje.
  if (matchedIntents.length > 1) {
    return null;
  }

  if (matchedIntents.length === 1) {
    const intent = matchedIntents[0]!;
    if (matchedProducts.length > 0 && intent !== 'productos') {
      return null;
    }
    return answerChip(intent, products);
  }

  if (matchedProducts.length > 0) {
    const isDirectProductQuery =
      PRODUCT_INTENT_PATTERN.test(normalized) || normalized.length <= 45;

    if (isDirectProductQuery) {
      return {
        answer: formatCatalogAnswer(matchedProducts),
        source: 'catalog',
        products: matchedProducts.map(toProductCard),
        suggestedChips: getChipsByIds(['envios', 'pagos', 'productos']),
      };
    }
  }

  return null;
}

export function defaultSuggestedChips() {
  return [...FAQ_CHIPS];
}
