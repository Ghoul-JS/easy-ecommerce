import fs from 'node:fs/promises';
import path from 'node:path';
import {
  MAX_IMAGE_BYTES,
  MediaValidationError,
  buildStoredFilename,
  detectImageFormat,
  isSafeFilename,
  type AllowedImageMime,
} from './validation';

export interface MediaItem {
  name: string;
  url: string;
  source: 'upload' | 'static';
  size: number;
  updatedAt: string;
}

export interface StoredUpload {
  bytes: Uint8Array;
  contentType: AllowedImageMime;
}

export interface MediaStorage {
  list(): Promise<MediaItem[]>;
  save(input: { originalName: string; bytes: Uint8Array }): Promise<MediaItem>;
  readUpload(filename: string): Promise<StoredUpload | null>;
}

export interface LocalMediaStorageOptions {
  uploadsDir?: string;
  staticDir?: string;
}

const RASTER_EXTENSION_RE = /\.(jpg|jpeg|png|webp)$/i;

interface InternalMediaEntry {
  item: MediaItem;
  mtimeMs: number;
}

function isInsideDirectory(rootDir: string, targetPath: string): boolean {
  const resolvedRoot = path.resolve(rootDir);
  const resolvedTarget = path.resolve(targetPath);
  const relative = path.relative(resolvedRoot, resolvedTarget);
  return relative !== '' && !relative.startsWith('..') && !path.isAbsolute(relative);
}

function isMissingDirError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error.code === 'ENOENT' || error.code === 'ENOTDIR')
  );
}

async function readDirectoryImages(
  dir: string,
  source: 'upload' | 'static',
  urlPrefix: string,
  requireSafeName: boolean,
): Promise<InternalMediaEntry[]> {
  let entries;
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch (error) {
    if (isMissingDirError(error)) return [];
    throw error;
  }

  const results: InternalMediaEntry[] = [];

  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const name = entry.name;
    if (!RASTER_EXTENSION_RE.test(name)) continue;
    if (requireSafeName && !isSafeFilename(name)) continue;

    const filePath = path.join(dir, name);
    try {
      const stats = await fs.stat(filePath);
      if (!stats.isFile()) continue;
      results.push({
        mtimeMs: stats.mtimeMs,
        item: {
          name,
          url: `${urlPrefix}${encodeURIComponent(name)}`,
          source,
          size: stats.size,
          updatedAt: stats.mtime.toISOString(),
        },
      });
    } catch (error) {
      if (isMissingDirError(error)) continue;
      throw error;
    }
  }

  return results;
}

export function createLocalMediaStorage(options: LocalMediaStorageOptions = {}): MediaStorage {
  const uploadsDir = path.resolve(options.uploadsDir ?? path.resolve(process.cwd(), 'uploads'));
  const staticDir = path.resolve(options.staticDir ?? path.resolve(process.cwd(), 'public', 'img'));

  return {
    async list(): Promise<MediaItem[]> {
      const [uploads, statics] = await Promise.all([
        readDirectoryImages(uploadsDir, 'upload', '/api/uploads/', true),
        readDirectoryImages(staticDir, 'static', '/img/', false),
      ]);

      uploads.sort((a, b) => b.mtimeMs - a.mtimeMs || a.item.name.localeCompare(b.item.name));
      statics.sort((a, b) => a.item.name.localeCompare(b.item.name));

      return [...uploads.map((e) => e.item), ...statics.map((e) => e.item)];
    },

    async save({ originalName, bytes }): Promise<MediaItem> {
      if (bytes.byteLength === 0) {
        throw new MediaValidationError('El archivo seleccionado está vacío.', 400);
      }

      if (bytes.byteLength > MAX_IMAGE_BYTES) {
        throw new MediaValidationError('La imagen supera el máximo permitido de 5 MB.', 413);
      }

      const format = detectImageFormat(bytes);
      if (!format) {
        throw new MediaValidationError(
          'Formato no permitido. Subí una imagen JPG, PNG o WebP válida.',
          400,
        );
      }

      const filename = buildStoredFilename(originalName, format.ext);
      const targetPath = path.resolve(uploadsDir, filename);

      if (!isSafeFilename(filename) || !isInsideDirectory(uploadsDir, targetPath)) {
        throw new MediaValidationError('Nombre de archivo inválido.', 400);
      }

      await fs.mkdir(uploadsDir, { recursive: true });
      await fs.writeFile(targetPath, bytes);
      const stats = await fs.stat(targetPath);

      return {
        name: filename,
        url: `/api/uploads/${filename}`,
        source: 'upload',
        size: stats.size,
        updatedAt: stats.mtime.toISOString(),
      };
    },

    async readUpload(filename: string): Promise<StoredUpload | null> {
      if (!isSafeFilename(filename)) {
        return null;
      }

      const targetPath = path.resolve(uploadsDir, filename);
      if (!isInsideDirectory(uploadsDir, targetPath)) {
        return null;
      }

      let buffer: Buffer;
      try {
        buffer = await fs.readFile(targetPath);
      } catch (error) {
        if (isMissingDirError(error)) return null;
        throw error;
      }

      const bytes = new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength);
      const format = detectImageFormat(bytes);
      if (!format) {
        return null;
      }

      return {
        bytes,
        contentType: format.mime,
      };
    },
  };
}

export const defaultMediaStorage = createLocalMediaStorage();
