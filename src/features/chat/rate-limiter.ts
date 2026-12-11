import { Redis } from '@upstash/redis';
import { env } from '../../env';
import { resolveUpstashCredentials } from '../../lib/upstash-session-driver';
import type { ChatRateLimiter, ChatRateLimitResult } from './ports';

export const DEFAULT_CHAT_RATE_LIMIT = 10;
export const DEFAULT_CHAT_RATE_WINDOW_SECONDS = 600;
const DEFAULT_KEY_PREFIX = 'chat:rl';
const MEMORY_CLEANUP_THRESHOLD = 100;

export interface RateLimitRedisClient {
  incr(key: string): Promise<number>;
  expire(key: string, seconds: number): Promise<number>;
  ttl(key: string): Promise<number>;
}

export interface ChatRateLimiterOptions {
  /** Máximo de consultas al LLM por ventana y cliente (default: 10). */
  limit?: number;
  /** Duración de la ventana en segundos (default: 600 = 10 min). */
  windowSeconds?: number;
  keyPrefix?: string;
  /** Cliente Redis inyectable para tests; en runtime se crea lazily desde Upstash env. */
  redis?: RateLimitRedisClient;
  /** Fuerza el modo en memoria (útil en tests aislados). */
  useMemoryOnly?: boolean;
  /** Reloj inyectable para tests deterministas del modo en memoria. */
  now?: () => number;
}

interface MemoryWindowEntry {
  count: number;
  resetAt: number;
}

function normalizeClientKey(clientKey: string): string {
  const cleaned = clientKey.trim().toLowerCase().replace(/[^a-z0-9:._-]/g, '_');
  return cleaned.slice(0, 120) || 'anonymous';
}

function resolveRuntimeUpstashCredentials(): {
  url: string | undefined;
  token: string | undefined;
} {
  return resolveUpstashCredentials(
    {},
    {
      UPSTASH_REDIS_REST_URL:
        process.env.UPSTASH_REDIS_REST_URL ?? env.UPSTASH_REDIS_REST_URL,
      UPSTASH_REDIS_REST_TOKEN:
        process.env.UPSTASH_REDIS_REST_TOKEN ?? env.UPSTASH_REDIS_REST_TOKEN,
      KV_REST_API_URL: process.env.KV_REST_API_URL ?? env.KV_REST_API_URL,
      KV_REST_API_TOKEN: process.env.KV_REST_API_TOKEN ?? env.KV_REST_API_TOKEN,
    },
  );
}

/**
 * Rate limiter de ventana fija para proteger el fallback al LLM.
 * - Producción (Vercel + Upstash): usa `INCR` + `EXPIRE` en Upstash Redis y
 *   aplica fail-open ante errores transitorios de red para nunca tirar el chat.
 * - Desarrollo local / tests sin Upstash: usa un `Map` en memoria con limpieza
 *   automática de entradas expiradas para evitar fugas de memoria.
 */
export function createChatRateLimiter(
  options: ChatRateLimiterOptions = {},
): ChatRateLimiter {
  const limit = options.limit ?? DEFAULT_CHAT_RATE_LIMIT;
  const windowSeconds = options.windowSeconds ?? DEFAULT_CHAT_RATE_WINDOW_SECONDS;
  const keyPrefix = options.keyPrefix ?? DEFAULT_KEY_PREFIX;
  const now = options.now ?? (() => Date.now());

  const memoryStore = new Map<string, MemoryWindowEntry>();
  let lazyRedis: RateLimitRedisClient | undefined = options.redis;

  const getRedisClient = (): RateLimitRedisClient | undefined => {
    if (options.useMemoryOnly) return undefined;
    if (lazyRedis) return lazyRedis;

    const { url, token } = resolveRuntimeUpstashCredentials();
    if (!url || !token) return undefined;

    lazyRedis = new Redis({ url, token });
    return lazyRedis;
  };

  const pruneExpiredMemory = (currentMs: number): void => {
    for (const [key, entry] of memoryStore.entries()) {
      if (entry.resetAt <= currentMs) {
        memoryStore.delete(key);
      }
    }
  };

  const checkMemory = (key: string): ChatRateLimitResult => {
    const currentMs = now();
    if (memoryStore.size >= MEMORY_CLEANUP_THRESHOLD) {
      pruneExpiredMemory(currentMs);
    }

    const windowMs = windowSeconds * 1000;
    const existing = memoryStore.get(key);

    if (!existing || existing.resetAt <= currentMs) {
      memoryStore.set(key, { count: 1, resetAt: currentMs + windowMs });
      return {
        allowed: true,
        remaining: Math.max(0, limit - 1),
      };
    }

    existing.count += 1;
    if (existing.count > limit) {
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((existing.resetAt - currentMs) / 1000),
      );
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds,
      };
    }

    return {
      allowed: true,
      remaining: Math.max(0, limit - existing.count),
    };
  };

  const checkRedis = async (
    client: RateLimitRedisClient,
    key: string,
  ): Promise<ChatRateLimitResult> => {
    try {
      const count = await client.incr(key);
      if (count === 1) {
        await client.expire(key, windowSeconds);
      }

      if (count > limit) {
        let retryAfterSeconds = windowSeconds;
        try {
          const ttl = await client.ttl(key);
          if (typeof ttl === 'number' && ttl > 0) {
            retryAfterSeconds = ttl;
          }
        } catch {
          // Usa la ventana por defecto si falla la consulta de TTL.
        }
        return {
          allowed: false,
          remaining: 0,
          retryAfterSeconds,
        };
      }

      return {
        allowed: true,
        remaining: Math.max(0, limit - count),
      };
    } catch (error) {
      console.warn(
        '[chat:rate-limiter] Redis error, failing open:',
        error instanceof Error ? error.message : 'unknown error',
      );
      return {
        allowed: true,
        remaining: limit,
      };
    }
  };

  return {
    async check(clientKey: string): Promise<ChatRateLimitResult> {
      const key = `${keyPrefix}:${normalizeClientKey(clientKey)}`;
      const redisClient = getRedisClient();
      if (redisClient) {
        return checkRedis(redisClient, key);
      }
      return checkMemory(key);
    },
  };
}
