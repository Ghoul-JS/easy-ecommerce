import { Redis, type RedisConfigNodejs } from '@upstash/redis';
import type { Driver, StorageValue, TransactionOptions } from 'unstorage';

const DRIVER_NAME = 'upstash-session';

export interface UpstashSessionDriverOptions extends Partial<RedisConfigNodejs> {
  /** Optional prefix applied to every Redis key (e.g. `session`). */
  base?: string;
  /** Default TTL in seconds applied on `setItem` unless overridden per call. */
  ttl?: number;
  /** Optional SCAN batch size hint. */
  scanCount?: number;
}

function normalizeKey(key?: string): string {
  if (!key) return '';
  return key.replace(/[:/\\]/g, ':').replace(/^[:/\\]|[:/\\]$/g, '');
}

function joinKeys(...keys: string[]): string {
  return keys.map((key) => normalizeKey(key)).filter(Boolean).join(':');
}

function escapeRedisGlob(pattern: string): string {
  return pattern.replace(/[*?[\]\\]/g, String.raw`\$&`);
}

/**
 * Resolves Upstash REST credentials lazily from explicit options or process.env.
 * Prefers `UPSTASH_REDIS_REST_*` and falls back to Vercel Marketplace's
 * `KV_REST_API_*` variables so both direct Upstash and Vercel Marketplace
 * integrations work without baking secrets into Astro's build manifest.
 */
export function resolveUpstashCredentials(
  options: Pick<UpstashSessionDriverOptions, 'url' | 'token'> = {},
  env: Record<string, string | undefined> = globalThis.process?.env ?? {},
): { url: string | undefined; token: string | undefined } {
  const url =
    options.url || env.UPSTASH_REDIS_REST_URL || env.KV_REST_API_URL || undefined;
  const token =
    options.token ||
    env.UPSTASH_REDIS_REST_TOKEN ||
    env.KV_REST_API_TOKEN ||
    undefined;
  return { url, token };
}

/**
 * Unstorage-compatible Astro session driver backed by `@upstash/redis`.
 * Instantiates the Redis client lazily on the first runtime storage call so
 * build-time evaluation never requires credentials and never serializes secrets.
 */
export default function upstashSessionDriver(
  options: UpstashSessionDriverOptions = {},
): Driver<UpstashSessionDriverOptions, Redis> {
  const base = normalizeKey(options.base);
  const resolveKey = (...keys: string[]): string => joinKeys(base, ...keys);
  const matchPattern = (subBase?: string): string => {
    const prefix = resolveKey(subBase || '');
    return prefix ? `${escapeRedisGlob(prefix)}:*` : '*';
  };
  const stripBase = (key: string): string =>
    base ? key.slice(base.length + 1) : key;

  let redisClient: Redis | undefined;

  const getClient = (): Redis => {
    if (redisClient) {
      return redisClient;
    }
    const { url, token } = resolveUpstashCredentials(options);
    if (!url || !token) {
      throw new Error(
        `[${DRIVER_NAME}] Missing Upstash Redis credentials. ` +
          'Set UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN or KV_REST_API_URL + KV_REST_API_TOKEN.',
      );
    }
    const {
      base: _base,
      ttl: _ttl,
      scanCount: _scanCount,
      url: _url,
      token: _token,
      ...redisOptions
    } = options;
    redisClient = new Redis({ ...redisOptions, url, token });
    return redisClient;
  };

  const scan = async (pattern: string): Promise<string[]> => {
    const client = getClient();
    const keys: string[] = [];
    let cursor = '0';
    do {
      const [nextCursor, scanKeys] = await client.scan(cursor, {
        match: pattern,
        count: options.scanCount,
      });
      cursor = String(nextCursor);
      keys.push(...scanKeys);
    } while (cursor !== '0');
    return keys;
  };

  return {
    name: DRIVER_NAME,
    flags: { ttl: true },
    getInstance: getClient,
    async hasItem(key: string): Promise<boolean> {
      return Boolean(await getClient().exists(resolveKey(key)));
    },
    async getItem(key: string): Promise<StorageValue> {
      return (await getClient().get<StorageValue>(resolveKey(key))) ?? null;
    },
    async getItemRaw(key: string): Promise<unknown> {
      return (await getClient().get(resolveKey(key))) ?? null;
    },
    async getItems(items: { key: string }[]) {
      if (items.length === 0) return [];
      const keys = items.map((item) => resolveKey(item.key));
      const data = await getClient().mget<StorageValue[]>(...keys);
      return keys.map((key, index) => ({
        key: stripBase(key),
        value: data[index] ?? null,
      }));
    },
    async setItem(
      key: string,
      value: string,
      tOptions?: TransactionOptions,
    ): Promise<void> {
      const ttl =
        typeof tOptions?.ttl === 'number' ? tOptions.ttl : options.ttl;
      await getClient().set(
        resolveKey(key),
        value,
        ttl && ttl > 0 ? { ex: ttl } : undefined,
      );
    },
    async removeItem(key: string): Promise<void> {
      await getClient().unlink(resolveKey(key));
    },
    async getKeys(subBase?: string): Promise<string[]> {
      const keys = await scan(matchPattern(subBase));
      return keys.map(stripBase);
    },
    async clear(subBase?: string): Promise<void> {
      const keys = await scan(matchPattern(subBase));
      if (keys.length === 0) {
        return;
      }
      await getClient().del(...keys);
    },
  };
}
