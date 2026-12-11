import { randomBytes } from 'node:crypto';

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export type AllowedImageMime = 'image/jpeg' | 'image/png' | 'image/webp';
export type AllowedImageExt = '.jpg' | '.png' | '.webp';

export interface DetectedImageFormat {
  mime: AllowedImageMime;
  ext: AllowedImageExt;
}

/**
 * Formatos raster permitidos. SVG queda excluido de forma deliberada
 * para evitar vectores XSS al servirse desde el mismo origen.
 */
export const ALLOWED_IMAGE_FORMATS: readonly DetectedImageFormat[] = [
  { mime: 'image/jpeg', ext: '.jpg' },
  { mime: 'image/png', ext: '.png' },
  { mime: 'image/webp', ext: '.webp' },
] as const;

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;
const RIFF_SIGNATURE = [0x52, 0x49, 0x46, 0x46] as const;
const WEBP_SIGNATURE = [0x57, 0x45, 0x42, 0x50] as const;

const SAFE_FILENAME_RE = /^[a-z0-9][a-z0-9._-]*\.(jpg|jpeg|png|webp)$/i;

export class MediaValidationError extends Error {
  readonly status: 400 | 413;

  constructor(message: string, status: 400 | 413 = 400) {
    super(message);
    this.name = 'MediaValidationError';
    this.status = status;
  }
}

function matchesAt(bytes: Uint8Array, offset: number, signature: readonly number[]): boolean {
  if (bytes.length < offset + signature.length) return false;
  for (let i = 0; i < signature.length; i += 1) {
    if (bytes[offset + i] !== signature[i]) return false;
  }
  return true;
}

/**
 * Detecta el formato real inspeccionando magic bytes (no confía en la extensión
 * ni en el MIME declarado por el cliente).
 */
export function detectImageFormat(bytes: Uint8Array): DetectedImageFormat | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { mime: 'image/jpeg', ext: '.jpg' };
  }

  if (matchesAt(bytes, 0, PNG_SIGNATURE)) {
    return { mime: 'image/png', ext: '.png' };
  }

  if (matchesAt(bytes, 0, RIFF_SIGNATURE) && matchesAt(bytes, 8, WEBP_SIGNATURE)) {
    return { mime: 'image/webp', ext: '.webp' };
  }

  return null;
}

export function sanitizeFilenameBase(originalName: string): string {
  const leaf = originalName.split(/[\\/]/).pop() ?? '';
  const withoutExt = leaf.replace(/\.[^.]+$/, '');
  const normalized = withoutExt
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/g, '');

  return normalized || 'imagen';
}

export function buildStoredFilename(originalName: string, ext: AllowedImageExt): string {
  const base = sanitizeFilenameBase(originalName);
  const timestamp36 = Date.now().toString(36);
  const randomHex6 = randomBytes(3).toString('hex');
  return `${base}-${timestamp36}-${randomHex6}${ext}`;
}

export function isSafeFilename(name: string): boolean {
  if (!name || name.includes('..') || name.includes('/') || name.includes('\\')) {
    return false;
  }
  return SAFE_FILENAME_RE.test(name);
}
