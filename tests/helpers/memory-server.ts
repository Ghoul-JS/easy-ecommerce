import { MongoMemoryServer } from 'mongodb-memory-server';

export { MongoMemoryServer };

/**
 * Arranque del mongod en memoria para tests.
 *
 * En máquinas Windows cargadas el arranque en frío puede superar la ventana
 * default de 10s (contención de disco entre suites paralelas): subimos el
 * launchTimeout a 60s y además vitest limita la concurrencia (maxForks: 2).
 */
export function createTestMongo(): Promise<MongoMemoryServer> {
  return MongoMemoryServer.create({ instance: { launchTimeout: 60_000 } });
}
