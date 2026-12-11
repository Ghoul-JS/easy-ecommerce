import { createHash, timingSafeEqual } from 'node:crypto';

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const HEX_PATTERN = /^[0-9a-fA-F]+$/;

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function resolvePropertyPath(data: Record<string, unknown>, path: string): string | null {
  if (!path) return null;
  const segments = path.split('.');
  let current: unknown = data;

  for (const segment of segments) {
    if (!segment || FORBIDDEN_KEYS.has(segment)) return null;
    if (!isPlainRecord(current)) return null;
    if (!Object.prototype.hasOwnProperty.call(current, segment)) return null;
    current = current[segment];
  }

  if (current === null || current === undefined || typeof current === 'object') {
    return null;
  }
  return String(current);
}

function safeEqualHex(expectedHex: string, candidate: string): boolean {
  const normalized = candidate.trim().toLowerCase();
  if (!HEX_PATTERN.test(normalized)) return false;

  const a = Buffer.from(expectedHex, 'utf8');
  const b = Buffer.from(normalized, 'utf8');
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Valida el checksum de eventos de Wompi según `docs.wompi.co`:
 * 1. Resuelve dinámicamente cada ruta de `signature.properties` dentro de `payload.data`.
 * 2. Concatena los valores en orden + `String(payload.timestamp)` + `eventsSecret`.
 * 3. Calcula SHA-256 hex y compara en tiempo constante con `signature.checksum`.
 * 4. Si se envía el header `x-event-checksum`, también exige coincidencia exacta.
 *
 * Falla seguro (devuelve `false`) ante payloads malformados, propiedades faltantes
 * o claves peligrosas (`__proto__`, `constructor`, `prototype`).
 */
export function verifyWompiWebhookChecksum(
  payload: unknown,
  eventsSecret: string,
  headerChecksum?: string | null,
): boolean {
  if (!eventsSecret || !isPlainRecord(payload)) return false;

  const { data, timestamp, signature } = payload;
  if (!isPlainRecord(data)) return false;

  const validTimestamp =
    (typeof timestamp === 'number' && Number.isFinite(timestamp)) ||
    (typeof timestamp === 'string' && /^\d+$/.test(timestamp.trim()));
  if (!validTimestamp) return false;
  const timestampStr = typeof timestamp === 'string' ? timestamp.trim() : String(timestamp);

  if (!isPlainRecord(signature)) return false;
  const { properties, checksum } = signature;
  if (!Array.isArray(properties) || properties.length === 0) return false;
  if (typeof checksum !== 'string' || !checksum.trim()) return false;

  const resolvedValues: string[] = [];
  for (const prop of properties) {
    if (typeof prop !== 'string') return false;
    const value = resolvePropertyPath(data, prop);
    if (value === null) return false;
    resolvedValues.push(value);
  }

  const concatenated = `${resolvedValues.join('')}${timestampStr}${eventsSecret}`;
  const expected = createHash('sha256').update(concatenated, 'utf8').digest('hex');

  if (!safeEqualHex(expected, checksum)) return false;

  if (headerChecksum !== undefined && headerChecksum !== null && headerChecksum.trim() !== '') {
    if (!safeEqualHex(expected, headerChecksum)) return false;
  }

  return true;
}
