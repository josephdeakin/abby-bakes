import { mkdir, open, readFile, unlink } from 'node:fs/promises';
import { resolve } from 'node:path';
import sharp from 'sharp';
import { z } from 'zod';

export const maxProductImages = 12;
export const maxProductImageBytes = 8 * 1024 * 1024;
export const maxProductImagePixels = 40_000_000;

const image = z.object({
  src: z
    .string()
    .max(100)
    .regex(/^\/(?:images\/[a-z0-9-]+\.webp|product-images\/[a-f0-9-]+\.webp)$/),
  alt: z.string().trim().min(1).max(250),
  width: z.number().int().positive().max(12_000),
  height: z.number().int().positive().max(12_000),
});

export const productImageList = z
  .array(image)
  .max(maxProductImages)
  .superRefine((images, context) => {
    const seen = new Set<string>();
    for (const { src } of images) {
      if (seen.has(src)) {
        context.addIssue({ code: 'custom', message: 'Images must be unique.' });
      }
      seen.add(src);
    }
  });

export const imageGallery = z
  .tuple([image], image)
  .superRefine((images, context) => {
    if (images.length > maxProductImages)
      context.addIssue({ code: 'custom', message: 'Too many product images.' });
  });

export interface ProductImageStorage {
  put(key: string, webp: Uint8Array): Promise<void>;
  read(key: string): Promise<Uint8Array | null>;
  remove(key: string): Promise<void>;
  publicUrl(key: string): string;
}

export class ProductImageStorageUnavailable extends Error {
  constructor() {
    super('Product image storage is not configured for this environment.');
    this.name = 'ProductImageStorageUnavailable';
  }
}

const imageKey = z.string().regex(/^[a-f0-9-]{36}$/);

export function createLocalProductImageStorage(
  directory = resolve(
    process.env.PRODUCT_IMAGE_STORAGE_DIR ?? 'var/product-images',
  ),
): ProductImageStorage {
  function filePath(key: string) {
    const valid = imageKey.parse(key);
    return resolve(directory, `${valid}.webp`);
  }

  return {
    async put(key, webp) {
      await mkdir(directory, { recursive: true, mode: 0o750 });
      const path = filePath(key);
      let created = false;
      let file: Awaited<ReturnType<typeof open>> | undefined;
      try {
        file = await open(path, 'wx', 0o640);
        created = true;
        await file.writeFile(webp);
        await file.sync();
      } catch (error) {
        if (created) {
          try {
            await unlink(path);
          } catch (cleanupError) {
            if (
              !(cleanupError instanceof Error) ||
              !('code' in cleanupError) ||
              cleanupError.code !== 'ENOENT'
            )
              console.error('A partial product image could not be removed.');
          }
        }
        throw error;
      } finally {
        await file?.close();
      }
    },
    async read(key) {
      try {
        return await readFile(filePath(key));
      } catch (error) {
        if (
          error instanceof Error &&
          'code' in error &&
          error.code === 'ENOENT'
        )
          return null;
        throw error;
      }
    },
    async remove(key) {
      try {
        await unlink(filePath(key));
      } catch (error) {
        if (
          !(error instanceof Error) ||
          !('code' in error) ||
          error.code !== 'ENOENT'
        )
          throw error;
      }
    },
    publicUrl(key) {
      return `/product-images/${imageKey.parse(key)}.webp`;
    },
  };
}

export function getProductImageStorage(): ProductImageStorage {
  if (process.env.NODE_ENV === 'production')
    throw new ProductImageStorageUnavailable();
  return createLocalProductImageStorage();
}

export async function readProductImage(key: string) {
  const parsed = imageKey.safeParse(key);
  if (!parsed.success) return null;
  return getProductImageStorage().read(parsed.data);
}

export async function prepareProductImage(bytes: Uint8Array) {
  if (bytes.byteLength === 0 || bytes.byteLength > maxProductImageBytes)
    return null;
  const png =
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a;
  const jpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const webp =
    bytes.length >= 12 &&
    String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF' &&
    String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP';
  if (!png && !jpeg && !webp) return null;
  try {
    const input = sharp(bytes, {
      limitInputPixels: maxProductImagePixels,
      failOn: 'error',
      sequentialRead: true,
    });
    const metadata = await input.metadata();
    if (
      !metadata.width ||
      !metadata.height ||
      metadata.width > 12_000 ||
      metadata.height > 12_000 ||
      metadata.width * metadata.height > maxProductImagePixels ||
      !['jpeg', 'png', 'webp'].includes(metadata.format ?? '')
    )
      return null;
    const { data, info } = await input
      .rotate()
      .resize({
        width: 2400,
        height: 2400,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp({ quality: 86, effort: 4 })
      .toBuffer({ resolveWithObject: true });
    if (data.byteLength > maxProductImageBytes) return null;
    return {
      webp: data,
      width: info.width,
      height: info.height,
    };
  } catch {
    return null;
  }
}
