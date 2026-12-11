import * as catalogRepository from '../catalog/repository';
import { createGeminiProvider } from './gemini-adapter';
import {
  answerChip,
  defaultSuggestedChips,
  findMatchingProducts,
  findMentionedProducts,
  matchDeterministicFaq,
  toProductCard,
} from './matcher';
import { getChipsByIds, isFaqChipId, STORE_POLICIES } from './policies';
import type {
  ChatCatalogReader,
  ChatLLMProvider,
  ChatProductSummary,
  ChatRateLimiter,
} from './ports';
import { buildChatSystemPrompt } from './prompt';
import { createChatRateLimiter } from './rate-limiter';
import type { ChatHistoryMessage, ChatResponse } from './schemas';

export interface ChatServiceDeps {
  catalog: ChatCatalogReader;
  llm: ChatLLMProvider;
  rateLimiter: ChatRateLimiter;
}

export interface ChatReplyInput {
  chipId?: string;
  message?: string;
  history?: ChatHistoryMessage[];
  clientKey: string;
}

export interface ChatServiceResult {
  status: 200 | 429;
  body: ChatResponse;
  retryAfterSeconds?: number;
}

export interface ChatService {
  reply(input: ChatReplyInput): Promise<ChatServiceResult>;
}

function buildGracefulFallback(
  message: string,
  products: readonly ChatProductSummary[],
): ChatResponse {
  const partialMatches = findMatchingProducts(message, products, 3, 4);
  if (partialMatches.length > 0) {
    return {
      answer:
        'No pude consultar al asistente inteligente en este momento, pero encontré estas opciones del catálogo relacionadas con tu búsqueda. ' +
        `También podés usar los accesos rápidos o escribirnos a ${STORE_POLICIES.contactEmail}.`,
      source: 'fallback',
      products: partialMatches.map(toProductCard),
      suggestedChips: getChipsByIds(['envios', 'pagos', 'productos', 'contacto']),
    };
  }

  return {
    answer:
      'No pude responder esa consulta en detalle ahora mismo, pero puedo ayudarte al instante con envíos, pagos, cambios, pedidos o catálogo usando las opciones de abajo. ' +
      `Si preferís atención directa, escribinos a ${STORE_POLICIES.contactEmail}.`,
    source: 'fallback',
    products: [],
    suggestedChips: defaultSuggestedChips(),
  };
}

export function createChatService(deps: ChatServiceDeps): ChatService {
  return {
    async reply(input: ChatReplyInput): Promise<ChatServiceResult> {
      let products: ChatProductSummary[] = [];
      try {
        products = await deps.catalog.listProducts();
      } catch (error) {
        console.warn(
          '[chat] Failed to load live catalog:',
          error instanceof Error ? error.message : 'unknown error',
        );
      }

      // 1. Chip rápido determinista ($0, sin consumir rate limit del LLM).
      if (input.chipId) {
        if (isFaqChipId(input.chipId)) {
          return {
            status: 200,
            body: answerChip(input.chipId, products),
          };
        }
        if (!input.message) {
          return {
            status: 200,
            body: {
              answer:
                'No reconocí esa opción, pero podés elegir cualquiera de estos accesos rápidos o escribirme tu consulta.',
              source: 'fallback',
              products: [],
              suggestedChips: defaultSuggestedChips(),
            },
          };
        }
      }

      const userMessage = input.message?.trim() ?? '';
      if (!userMessage) {
        return {
          status: 200,
          body: {
            answer:
              'Elegí una de las opciones rápidas o contame en qué te puedo ayudar.',
            source: 'fallback',
            products: [],
            suggestedChips: defaultSuggestedChips(),
          },
        };
      }

      // 2. Matcher determinista de FAQ / catálogo en vivo ($0, sin consumir rate limit).
      const deterministic = matchDeterministicFaq(userMessage, products);
      if (deterministic) {
        return {
          status: 200,
          body: deterministic,
        };
      }

      // 3. Ruta de fallback con LLM (protegida por rate limit).
      const rate = await deps.rateLimiter.check(input.clientKey);
      if (!rate.allowed) {
        const retryAfterSeconds = rate.retryAfterSeconds ?? 60;
        return {
          status: 429,
          retryAfterSeconds,
          body: {
            answer:
              'Recibimos varias consultas seguidas desde tu conexión. ' +
              `Mientras esperás unos minutos, podés usar las opciones rápidas de abajo o escribirnos a ${STORE_POLICIES.contactEmail}.`,
            source: 'fallback',
            products: [],
            suggestedChips: defaultSuggestedChips(),
            rateLimited: true,
          },
        };
      }

      if (!deps.llm.isConfigured()) {
        return {
          status: 200,
          body: buildGracefulFallback(userMessage, products),
        };
      }

      try {
        const system = buildChatSystemPrompt(products);
        const messages: ChatHistoryMessage[] = [
          ...(input.history ?? []),
          { role: 'user', content: userMessage },
        ];
        const answer = await deps.llm.generateReply({ system, messages });
        const mentioned = findMentionedProducts(answer, userMessage, products, 3);

        return {
          status: 200,
          body: {
            answer,
            source: 'llm',
            products: mentioned.map(toProductCard),
            suggestedChips: getChipsByIds(['envios', 'pagos', 'devoluciones']),
          },
        };
      } catch (error) {
        console.warn(
          '[chat] LLM fallback triggered:',
          error instanceof Error ? error.message : 'unknown error',
        );
        return {
          status: 200,
          body: buildGracefulFallback(userMessage, products),
        };
      }
    },
  };
}

export const chatService: ChatService = createChatService({
  catalog: {
    listProducts: () => catalogRepository.findAll(),
  },
  llm: createGeminiProvider(),
  rateLimiter: createChatRateLimiter(),
});
