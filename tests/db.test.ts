import mongoose from 'mongoose';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { connectDB } from '../src/lib/db';

const g = globalThis as typeof globalThis & {
  __dbPromise?: Promise<mongoose.Connection>;
};

describe('connectDB', () => {
  afterEach(() => {
    g.__dbPromise = undefined;
    vi.restoreAllMocks();
  });

  it('passes serverSelectionTimeoutMS and caches the connection promise', async () => {
    const fakeConnection = { name: 'fake-conn' } as unknown as mongoose.Connection;
    const connectSpy = vi
      .spyOn(mongoose, 'connect')
      .mockResolvedValue({ connection: fakeConnection } as unknown as typeof mongoose);

    const [first, second] = await Promise.all([
      connectDB('mongodb://example.test/db'),
      connectDB('mongodb://example.test/db'),
    ]);

    expect(first).toBe(fakeConnection);
    expect(second).toBe(fakeConnection);
    expect(connectSpy).toHaveBeenCalledTimes(1);
    expect(connectSpy).toHaveBeenCalledWith('mongodb://example.test/db', {
      serverSelectionTimeoutMS: 10_000,
    });
  });

  it('clears the cached promise on failure so subsequent calls can retry', async () => {
    const fakeConnection = { name: 'recovered-conn' } as unknown as mongoose.Connection;
    const connectSpy = vi
      .spyOn(mongoose, 'connect')
      .mockRejectedValueOnce(new Error('transient Atlas timeout'))
      .mockResolvedValueOnce({ connection: fakeConnection } as unknown as typeof mongoose);

    await expect(connectDB('mongodb://example.test/db')).rejects.toThrow(
      'transient Atlas timeout',
    );
    expect(g.__dbPromise).toBeUndefined();

    const recovered = await connectDB('mongodb://example.test/db');
    expect(recovered).toBe(fakeConnection);
    expect(connectSpy).toHaveBeenCalledTimes(2);
  });
});
