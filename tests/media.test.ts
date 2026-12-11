import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  ALLOWED_IMAGE_FORMATS,
  MAX_IMAGE_BYTES,
  MediaValidationError,
  buildStoredFilename,
  detectImageFormat,
  isSafeFilename,
  sanitizeFilenameBase,
} from '../src/features/media/validation';
import { createLocalMediaStorage } from '../src/features/media/storage';

const JPEG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]);
const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
const WEBP_BYTES = new Uint8Array([
  0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x20,
]);
const SVG_BYTES = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
const TEXT_BYTES = new TextEncoder().encode('hello world not an image');

describe('media validation', () => {
  it('exposes only raster formats and excludes SVG', () => {
    const mimes = ALLOWED_IMAGE_FORMATS.map((f) => f.mime);
    expect(mimes).toEqual(['image/jpeg', 'image/png', 'image/webp']);
    expect(mimes).not.toContain('image/svg+xml');
  });

  it('detects valid JPEG, PNG and WebP magic bytes', () => {
    expect(detectImageFormat(JPEG_BYTES)).toEqual({ mime: 'image/jpeg', ext: '.jpg' });
    expect(detectImageFormat(PNG_BYTES)).toEqual({ mime: 'image/png', ext: '.png' });
    expect(detectImageFormat(WEBP_BYTES)).toEqual({ mime: 'image/webp', ext: '.webp' });
  });

  it('rejects SVG, plain text, empty and truncated buffers', () => {
    expect(detectImageFormat(SVG_BYTES)).toBeNull();
    expect(detectImageFormat(TEXT_BYTES)).toBeNull();
    expect(detectImageFormat(new Uint8Array([]))).toBeNull();
    expect(detectImageFormat(new Uint8Array([0xff, 0xd8]))).toBeNull();
    expect(detectImageFormat(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toBeNull();
    // RIFF header without WEBP marker (e.g., WAV)
    expect(
      detectImageFormat(
        new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x41, 0x56, 0x45]),
      ),
    ).toBeNull();
  });

  it('sanitizes filename bases cleanly', () => {
    expect(sanitizeFilenameBase('Remera Básica Blanca (2026).JPG')).toBe('remera-basica-blanca-2026');
    expect(sanitizeFilenameBase('Ñoño___Camisa---Verano.webp')).toBe('nono-camisa-verano');
    expect(sanitizeFilenameBase('.../../../evil/Archivo Con Espacios.png')).toBe(
      'archivo-con-espacios',
    );
    expect(sanitizeFilenameBase('!!!@@@###.png')).toBe('imagen');
    expect(sanitizeFilenameBase('')).toBe('imagen');

    const longName = sanitizeFilenameBase(`${'a'.repeat(60)}.jpg`);
    expect(longName.length).toBeLessThanOrEqual(40);
    expect(longName).toBe('a'.repeat(40));
  });

  it('builds unique safe stored filenames', () => {
    const filename = buildStoredFilename('Campera Edición Especial.png', '.png');
    expect(filename).toMatch(/^campera-edicion-especial-[a-z0-9]+-[a-f0-9]{6}\.png$/);
    expect(isSafeFilename(filename)).toBe(true);
  });

  it('validates safe filenames and blocks traversal or SVG', () => {
    expect(isSafeFilename('remera-basica.jpg')).toBe(true);
    expect(isSafeFilename('foto_01.webp')).toBe(true);
    expect(isSafeFilename('Buzo.PNG')).toBe(true);

    expect(isSafeFilename('../secret.jpg')).toBe(false);
    expect(isSafeFilename('sub/file.jpg')).toBe(false);
    expect(isSafeFilename('sub\\file.jpg')).toBe(false);
    expect(isSafeFilename('a..b.jpg')).toBe(false);
    expect(isSafeFilename('.hidden.jpg')).toBe(false);
    expect(isSafeFilename('vector.svg')).toBe(false);
    expect(isSafeFilename('script.js')).toBe(false);
    expect(isSafeFilename('')).toBe(false);
  });
});

describe('createLocalMediaStorage', () => {
  let tempRoot: string;
  let uploadsDir: string;
  let staticDir: string;

  beforeEach(async () => {
    tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'nomade-media-test-'));
    uploadsDir = path.join(tempRoot, 'uploads');
    staticDir = path.join(tempRoot, 'public-img');
  });

  afterEach(async () => {
    await fs.rm(tempRoot, { recursive: true, force: true });
  });

  it('does not fail when uploads or static directories do not exist', async () => {
    const storage = createLocalMediaStorage({ uploadsDir, staticDir });
    const items = await storage.list();
    expect(items).toEqual([]);
  });

  it('persists valid images and serves them via readUpload', async () => {
    const storage = createLocalMediaStorage({ uploadsDir, staticDir });

    const saved = await storage.save({
      originalName: 'Buzo Algodón.png',
      bytes: PNG_BYTES,
    });

    expect(saved.source).toBe('upload');
    expect(saved.name).toMatch(/^buzo-algodon-[a-z0-9]+-[a-f0-9]{6}\.png$/);
    expect(saved.url).toBe(`/api/uploads/${saved.name}`);
    expect(saved.size).toBe(PNG_BYTES.byteLength);

    const loaded = await storage.readUpload(saved.name);
    expect(loaded).not.toBeNull();
    expect(loaded?.contentType).toBe('image/png');
    expect(Buffer.from(loaded!.bytes)).toEqual(Buffer.from(PNG_BYTES));
  });

  it('rejects oversized (>5 MB), empty, and non-raster uploads', async () => {
    const storage = createLocalMediaStorage({ uploadsDir, staticDir });

    await expect(
      storage.save({ originalName: 'empty.jpg', bytes: new Uint8Array([]) }),
    ).rejects.toMatchObject({
      name: 'MediaValidationError',
      status: 400,
    });

    const oversized = new Uint8Array(MAX_IMAGE_BYTES + 1);
    oversized.set(JPEG_BYTES, 0);

    let caughtOversized: unknown;
    try {
      await storage.save({ originalName: 'huge.jpg', bytes: oversized });
    } catch (err) {
      caughtOversized = err;
    }
    expect(caughtOversized).toBeInstanceOf(MediaValidationError);
    expect((caughtOversized as MediaValidationError).status).toBe(413);

    await expect(
      storage.save({ originalName: 'malicious.jpg', bytes: SVG_BYTES }),
    ).rejects.toMatchObject({
      name: 'MediaValidationError',
      status: 400,
    });
  });

  it('lists uploads (newest first) before static raster images and skips SVGs', async () => {
    await fs.mkdir(staticDir, { recursive: true });
    await fs.writeFile(path.join(staticDir, 'zeta.jpg'), JPEG_BYTES);
    await fs.writeFile(path.join(staticDir, 'alfa.webp'), WEBP_BYTES);
    await fs.writeFile(path.join(staticDir, 'ignored.svg'), SVG_BYTES);
    await fs.writeFile(path.join(staticDir, 'notes.txt'), TEXT_BYTES);

    const storage = createLocalMediaStorage({ uploadsDir, staticDir });

    const first = await storage.save({ originalName: 'primera.jpg', bytes: JPEG_BYTES });
    const second = await storage.save({ originalName: 'segunda.webp', bytes: WEBP_BYTES });

    // Force distinct mtimes so ordering is deterministic across fast filesystems
    const olderTime = new Date(Date.now() - 10_000);
    const newerTime = new Date(Date.now());
    await fs.utimes(path.join(uploadsDir, first.name), olderTime, olderTime);
    await fs.utimes(path.join(uploadsDir, second.name), newerTime, newerTime);

    const items = await storage.list();
    expect(items.map((item) => ({ name: item.name, source: item.source, url: item.url }))).toEqual([
      { name: second.name, source: 'upload', url: `/api/uploads/${second.name}` },
      { name: first.name, source: 'upload', url: `/api/uploads/${first.name}` },
      { name: 'alfa.webp', source: 'static', url: '/img/alfa.webp' },
      { name: 'zeta.jpg', source: 'static', url: '/img/zeta.jpg' },
    ]);
  });

  it('returns null from readUpload for path traversal, invalid filenames, or missing files', async () => {
    await fs.mkdir(uploadsDir, { recursive: true });
    await fs.writeFile(path.join(tempRoot, 'outside.jpg'), JPEG_BYTES);

    const storage = createLocalMediaStorage({ uploadsDir, staticDir });

    expect(await storage.readUpload('../outside.jpg')).toBeNull();
    expect(await storage.readUpload('..\\outside.jpg')).toBeNull();
    expect(await storage.readUpload('evil.svg')).toBeNull();
    expect(await storage.readUpload('does-not-exist.jpg')).toBeNull();
  });
});
