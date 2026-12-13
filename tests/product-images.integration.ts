import { randomBytes } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { eq } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { expect, test, vi } from 'vitest';
import { demoProducts } from '../src/modules/catalogue/demo-data.server';
import {
  catalogueAudit,
  categories,
  products,
  variants,
} from '../src/modules/catalogue/schema';
import {
  changeCatalogue,
  readCatalogue,
  uploadProductImage,
} from '../src/modules/catalogue/server';
import {
  createLocalProductImageStorage,
  getProductImageStorage,
  readProductImage,
} from '../src/modules/catalogue/images.server';
import { provisionAdmin } from '../src/modules/identity/provision.server';
import { identity_users } from '../src/modules/identity/schema';
import { signInAdmin } from '../src/modules/identity/server';
import { connectTestDatabase } from './test-database';

test('product uploads validate content, persist safely and support ordered alt text edits', async () => {
  vi.stubEnv('DATABASE_URL', process.env.TEST_DATABASE_URL);
  const origin = 'https://admin.example.test';
  vi.stubEnv('ADMIN_ORIGIN', origin);
  vi.stubEnv('BETTER_AUTH_SECRET', randomBytes(32).toString('hex'));
  const directory = await mkdtemp(join(tmpdir(), 'abby-product-images-'));
  vi.stubEnv('PRODUCT_IMAGE_STORAGE_DIR', directory);
  const db = await connectTestDatabase();
  const suffix = randomBytes(6).toString('hex');
  const slug = `image-fixture-${suffix}`;
  const categoryId = `image-category-${suffix}`;
  const email = `${slug}@example.test`;
  const password = randomBytes(24).toString('hex');
  let cookie = '';
  let uploadedKey = '';

  try {
    await migrate(db, { migrationsFolder: './drizzle' });
    await db.insert(categories).values({ id: categoryId, name: 'Image tests' });
    await db.insert(products).values({
      slug,
      name: 'Synthetic image fixture',
      categoryId,
      description: 'A test-only product.',
      images: demoProducts[0].images,
      featuredImageIndex: 0,
      published: true,
    });
    await db.insert(variants).values({
      productSlug: slug,
      id: 'four',
      name: 'Box of 4',
      price: 1200,
      availability: 'available',
    });
    expect(await provisionAdmin(db, email, password)).toBe(true);
    const signedIn = await signInAdmin(
      new Request(new URL('/admin/sign-in/', origin), {
        method: 'POST',
        headers: { origin },
        body: new URLSearchParams({ email, password }),
      }),
      '192.0.2.26',
    );
    expect(signedIn.ok).toBe(true);
    cookie = signedIn.headers
      .getSetCookie()
      .map((value) => value.split(';')[0])
      .join('; ');

    const imageBytes = await sharp({
      create: {
        width: 80,
        height: 40,
        channels: 3,
        background: { r: 156, g: 71, b: 48 },
      },
    })
      .png()
      .toBuffer();
    const upload = (
      file: File,
      alt: string,
      from = origin,
      session = cookie,
    ) => {
      const form = new FormData();
      form.set('image', file);
      form.set('alt', alt);
      const headers = new Headers({ origin: from });
      if (session) headers.set('cookie', session);
      return uploadProductImage(
        new Request(new URL(`/admin/catalogue/images/${slug}`, origin), {
          method: 'POST',
          headers,
          body: form,
        }),
        slug,
      );
    };
    const validFile = () =>
      new File([imageBytes], 'bake.png', { type: 'image/png' });
    expect(
      await upload(validFile(), 'Freshly baked test tart', origin, ''),
    ).toMatchObject({
      ok: false,
      status: 403,
    });
    expect(
      await upload(
        validFile(),
        'Freshly baked test tart',
        'https://other.example.test',
      ),
    ).toMatchObject({ ok: false, status: 403 });
    expect(
      await upload(
        new File(['<script>alert(1)</script>'], 'bake.png', {
          type: 'image/png',
        }),
        'Test image',
      ),
    ).toMatchObject({ ok: false, status: 415 });
    expect(
      await upload(
        new File([new Uint8Array(8 * 1024 * 1024 + 1)], 'large.png', {
          type: 'image/png',
        }),
        'Test image',
      ),
    ).toMatchObject({ ok: false, status: 413 });

    const added = await upload(validFile(), 'A small test tart on a plate');
    expect(added).toMatchObject({
      ok: true,
      location: `/admin/catalogue/products/${slug}/images/`,
    });
    let [storedProduct] = await db
      .select()
      .from(products)
      .where(eq(products.slug, slug));
    const currentImages = storedProduct?.images;
    expect(Array.isArray(currentImages)).toBe(true);
    if (!Array.isArray(currentImages))
      throw new Error('The product image did not persist.');
    const uploadedImage = currentImages.find(
      (
        image,
      ): image is { src: string; alt: string; width: number; height: number } =>
        typeof image === 'object' &&
        image !== null &&
        'src' in image &&
        typeof image.src === 'string' &&
        image.src.startsWith('/product-images/'),
    );
    expect(uploadedImage).toMatchObject({
      alt: 'A small test tart on a plate',
      width: 80,
      height: 40,
    });
    if (!uploadedImage)
      throw new Error('The stored image metadata was missing.');
    const key =
      uploadedImage.src
        .split('/')
        .at(-1)
        ?.replace(/\.webp$/, '') ?? '';
    uploadedKey = key;
    const savedImage = await readProductImage(key);
    expect(savedImage).not.toBeNull();
    expect(await sharp(Buffer.from(savedImage ?? [])).metadata()).toMatchObject(
      { format: 'webp', width: 80, height: 40 },
    );
    expect(
      (await readCatalogue(db)).products.find(
        ({ slug: itemSlug }) => itemSlug === slug,
      )?.images,
    ).toHaveLength(3);

    const reordered = [
      uploadedImage,
      ...currentImages.filter((image) => image !== uploadedImage),
    ];
    const firstImage = reordered[0];
    if (!firstImage)
      throw new Error('The uploaded image was not in the gallery.');
    reordered[0] = { ...firstImage, alt: 'Edited test tart on a plate' };
    const saveImages = (
      expected: unknown,
      next: unknown,
      session = cookie,
      from = origin,
    ) => {
      const fields = new URLSearchParams({
        operation: 'save-product-images',
        slug,
        expectedImages: JSON.stringify(expected),
        images: JSON.stringify(next),
      });
      const headers = new Headers({
        origin: from,
        'content-type': 'application/x-www-form-urlencoded',
      });
      if (session) headers.set('cookie', session);
      return changeCatalogue(
        new Request(new URL('/admin/catalogue/change/', origin), {
          method: 'POST',
          headers,
          body: fields,
        }),
      );
    };
    expect(await saveImages(currentImages, reordered)).toMatchObject({
      ok: true,
    });
    storedProduct = (
      await db.select().from(products).where(eq(products.slug, slug))
    )[0];
    expect(storedProduct?.featuredImageIndex).toBe(1);
    const freshImages = storedProduct?.images;
    expect(freshImages).toEqual(reordered);
    expect(await saveImages(currentImages, reordered)).toMatchObject({
      ok: false,
      status: 409,
    });
    expect(await saveImages(reordered, reordered, '')).toMatchObject({
      ok: false,
      status: 403,
    });
    expect(
      await saveImages(
        reordered,
        reordered,
        cookie,
        'https://other.example.test',
      ),
    ).toMatchObject({ ok: false, status: 403 });

    const withoutUpload = reordered.filter(
      (image) => image.src !== uploadedImage.src,
    );
    expect(await saveImages(reordered, withoutUpload)).toMatchObject({
      ok: true,
    });
    expect(
      await createLocalProductImageStorage(directory).read(key),
    ).toBeNull();
    uploadedKey = '';
    const audit = await db
      .select()
      .from(catalogueAudit)
      .where(eq(catalogueAudit.entityId, slug));
    expect(audit.map(({ operation }) => operation)).toEqual([
      'upload-product-image',
      'save-product-images',
      'save-product-images',
    ]);
    vi.stubEnv('NODE_ENV', 'production');
    expect(() => getProductImageStorage()).toThrow('not configured');
  } finally {
    if (uploadedKey)
      await createLocalProductImageStorage(directory).remove(uploadedKey);
    try {
      await db.delete(catalogueAudit).where(eq(catalogueAudit.entityId, slug));
      await db.delete(variants).where(eq(variants.productSlug, slug));
      await db.delete(products).where(eq(products.slug, slug));
      await db.delete(categories).where(eq(categories.id, categoryId));
      await db.delete(identity_users).where(eq(identity_users.email, email));
    } finally {
      await db.$client.end();
      await rm(directory, { recursive: true, force: true });
      vi.unstubAllEnvs();
    }
  }
});
