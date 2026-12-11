import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const {
  redisCtorSpy,
  existsSpy,
  getSpy,
  mgetSpy,
  setSpy,
  unlinkSpy,
  scanSpy,
  delSpy,
} = vi.hoisted(() => ({
  redisCtorSpy: vi.fn(),
  existsSpy: vi.fn(),
  getSpy: vi.fn(),
  mgetSpy: vi.fn(),
  setSpy: vi.fn(),
  unlinkSpy: vi.fn(),
  scanSpy: vi.fn(),
  delSpy: vi.fn(),
}));

vi.mock('@upstash/redis', () => ({
  Redis: class MockRedis {
    constructor(config: unknown) {
      redisCtorSpy(config);
    }
    exists = existsSpy;
    get = getSpy;
    mget = mgetSpy;
    set = setSpy;
    unlink = unlinkSpy;
    scan = scanSpy;
    del = delSpy;
  },
}));

import upstashSessionDriver, {
  resolveUpstashCredentials,
} from '../src/lib/upstash-session-driver';

const ENV_KEYS = [
  'UPSTASH_REDIS_REST_URL',
  'UPSTASH_REDIS_REST_TOKEN',
  'KV_REST_API_URL',
  'KV_REST_API_TOKEN',
] as const;

describe('upstashSessionDriver', () => {
  const savedEnv: Partial<Record<(typeof ENV_KEYS)[number], string | undefined>> =
    {};

  beforeEach(() => {
    for (const key of ENV_KEYS) {
      savedEnv[key] = process.env[key];
      delete process.env[key];
    }
    vi.clearAllMocks();
  });

  afterEach(() => {
    for (const key of ENV_KEYS) {
      if (savedEnv[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = savedEnv[key];
      }
    }
  });

  it('does not throw or instantiate Redis at construction time when env vars are absent', () => {
    const driver = upstashSessionDriver({ base: 'session', ttl: 604_800 });

    expect(driver).toBeDefined();
    expect(driver.name).toBe('upstash-session');
    expect(redisCtorSpy).not.toHaveBeenCalled();
  });

  it('throws a descriptive error lazily on first runtime operation when credentials are missing', async () => {
    const driver = upstashSessionDriver({ base: 'session', ttl: 604_800 });

    await expect(driver.getItem('abc')).rejects.toThrow(
      /Missing Upstash Redis credentials/,
    );
    expect(redisCtorSpy).not.toHaveBeenCalled();
  });

  it('resolves KV_REST_API_URL and KV_REST_API_TOKEN when UPSTASH_REDIS_REST_* are unset', async () => {
    process.env.KV_REST_API_URL = 'https://kv-marketplace.upstash.io';
    process.env.KV_REST_API_TOKEN = 'kv-secret-token';
    getSpy.mockResolvedValueOnce('{"ok":true}');

    const driver = upstashSessionDriver({ base: 'session', ttl: 604_800 });
    expect(redisCtorSpy).not.toHaveBeenCalled();

    const value = await driver.getItem('sid-1');

    expect(value).toBe('{"ok":true}');
    expect(redisCtorSpy).toHaveBeenCalledTimes(1);
    expect(redisCtorSpy).toHaveBeenCalledWith({
      url: 'https://kv-marketplace.upstash.io',
      token: 'kv-secret-token',
    });
    expect(getSpy).toHaveBeenCalledWith('session:sid-1');
  });

  it('prefers UPSTASH_REDIS_REST_* over KV_REST_API_* when both are set', async () => {
    process.env.UPSTASH_REDIS_REST_URL = 'https://direct-upstash.upstash.io';
    process.env.UPSTASH_REDIS_REST_TOKEN = 'direct-upstash-token';
    process.env.KV_REST_API_URL = 'https://kv-marketplace.upstash.io';
    process.env.KV_REST_API_TOKEN = 'kv-secret-token';
    getSpy.mockResolvedValueOnce(null);

    expect(resolveUpstashCredentials()).toEqual({
      url: 'https://direct-upstash.upstash.io',
      token: 'direct-upstash-token',
    });

    const driver = upstashSessionDriver({ base: 'session', ttl: 3600 });
    await driver.getItem('sid-2');

    expect(redisCtorSpy).toHaveBeenCalledTimes(1);
    expect(redisCtorSpy).toHaveBeenCalledWith({
      url: 'https://direct-upstash.upstash.io',
      token: 'direct-upstash-token',
    });
  });

  it('enforces base prefix, default and per-call ttl, and supports core storage operations', async () => {
    process.env.KV_REST_API_URL = 'https://kv-marketplace.upstash.io';
    process.env.KV_REST_API_TOKEN = 'kv-secret-token';

    existsSpy.mockResolvedValueOnce(1);
    getSpy.mockResolvedValueOnce('raw-payload');
    setSpy.mockResolvedValue('OK');
    unlinkSpy.mockResolvedValueOnce(1);
    scanSpy
      .mockResolvedValueOnce(['0', ['session:a', 'session:b']])
      .mockResolvedValueOnce(['0', ['session:a', 'session:b']]);
    delSpy.mockResolvedValueOnce(2);

    const driver = upstashSessionDriver({
      base: 'session',
      ttl: 604_800,
      scanCount: 50,
    });

    await driver.setItem?.('s1', 'payload-1', {});
    expect(setSpy).toHaveBeenNthCalledWith(1, 'session:s1', 'payload-1', {
      ex: 604_800,
    });

    await driver.setItem?.('s2', 'payload-2', { ttl: 120 });
    expect(setSpy).toHaveBeenNthCalledWith(2, 'session:s2', 'payload-2', {
      ex: 120,
    });

    expect(await driver.hasItem('s1', {})).toBe(true);
    expect(existsSpy).toHaveBeenCalledWith('session:s1');

    expect(await driver.getItemRaw?.('s1', {})).toBe('raw-payload');
    expect(getSpy).toHaveBeenCalledWith('session:s1');

    await driver.removeItem?.('s1', {});
    expect(unlinkSpy).toHaveBeenCalledWith('session:s1');

    const keys = await driver.getKeys('', {});
    expect(keys).toEqual(['a', 'b']);
    expect(scanSpy).toHaveBeenCalledWith('0', {
      match: 'session:*',
      count: 50,
    });

    await driver.clear?.('', {});
    expect(delSpy).toHaveBeenCalledWith('session:a', 'session:b');

    // Reuses the lazily-created Redis client across all operations.
    expect(redisCtorSpy).toHaveBeenCalledTimes(1);
  });
});
