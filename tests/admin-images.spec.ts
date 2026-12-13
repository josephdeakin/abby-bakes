import { randomBytes } from 'node:crypto';
import { eq } from 'drizzle-orm';
import sharp from 'sharp';
import AxeBuilder from '@axe-core/playwright';
import {
  expect,
  request,
  test,
  type Page,
  type TestInfo,
} from '@playwright/test';
import { demoProducts } from '../src/modules/catalogue/demo-data.server';
import {
  catalogueAudit,
  products,
  variants,
} from '../src/modules/catalogue/schema';
import { createLocalProductImageStorage } from '../src/modules/catalogue/images.server';
import { provisionAdmin } from '../src/modules/identity/provision.server';
import {
  identity_rate_limits,
  identity_users,
} from '../src/modules/identity/schema';
import { connectTestDatabase } from './test-database';

const widths = [320, 375, 390, 768, 1024, 1440];

async function captureLayouts(page: Page, info: TestInfo) {
  await expect(page.locator('astro-island[ssr]')).toHaveCount(0);
  for (const width of widths) {
    await page.setViewportSize({ width, height: 844 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
      `Page width at ${width}px`,
    ).toBe(width);
    const targets = page
      .locator('main :is(button, a, input:not([type="hidden"]))')
      .filter({ visible: true });
    for (const target of await targets.all()) {
      expect((await target.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    }
    const accessibility = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(
      accessibility.violations.map(({ id, nodes }) => ({
        id,
        targets: nodes.map(({ target }) => target),
      })),
    ).toEqual([]);
    await page.screenshot({
      path: info.outputPath(`product-images-${width}.png`),
      fullPage: true,
    });
  }
  await page.setViewportSize({ width: 390, height: 844 });
}

test('administrator uploads, orders, edits and removes product images', async ({
  page,
  baseURL,
}, info) => {
  test.setTimeout(90_000);
  const db = await connectTestDatabase();
  const slug = `image-browser-${randomBytes(6).toString('hex')}`;
  const emptySlug = `${slug}-empty`;
  const email = `${slug}@example.test`;
  const password = randomBytes(24).toString('hex');
  const route = `/admin/catalogue/products/${slug}/images/`;
  const productRoute = `/shop/${slug}/`;
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    const expectedInvalidUpload =
      message
        .location()
        .url.endsWith(`/admin/catalogue/images/${emptySlug}/`) &&
      /^Failed to load resource: the server responded with a status of 415\b/.test(
        message.text(),
      );
    if (message.type() === 'error' && !expectedInvalidUpload)
      errors.push(message.text());
  });
  await page.emulateMedia({ reducedMotion: 'reduce' });

  try {
    await db.insert(products).values({
      slug,
      name: 'Synthetic image test product',
      categoryId: 'cookies',
      description: 'A product created for browser verification.',
      images: demoProducts[0].images,
      published: true,
    });
    await db.insert(variants).values({
      productSlug: slug,
      id: 'four',
      name: 'Box of 4',
      price: 1200,
      availability: 'available',
    });
    await provisionAdmin(db, email, password);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/admin/sign-in/');
    await expect(page.locator('astro-island[ssr]')).toHaveCount(0);
    await page.getByLabel('Email address').fill(email);
    await page.getByLabel('Password').fill(password);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page).toHaveURL(/\/admin\/$/);
    await page.goto(`/admin/catalogue/products/${slug}/`);
    await page.getByRole('link', { name: 'Manage product images' }).click();
    await expect(
      page.getByRole('heading', { name: 'Upload a product image' }),
    ).toBeVisible();
    await captureLayouts(page, info);

    const imageFile = await sharp({
      create: {
        width: 240,
        height: 160,
        channels: 3,
        background: { r: 156, g: 71, b: 48 },
      },
    })
      .png()
      .toBuffer();
    await page.locator('input[type="file"]').setInputFiles({
      name: 'synthetic-tart.png',
      mimeType: 'image/png',
      buffer: imageFile,
    });
    await page
      .getByLabel('Image alt text')
      .fill('A freshly baked tart on a plate');
    await page.getByRole('button', { name: 'Upload image' }).click();
    await expect(page).toHaveURL(new RegExp(`${slug}/images/\\?uploaded=1`));
    await expect(page.getByText('Product image uploaded.')).toBeVisible();
    await expect(
      page.getByRole('textbox', { name: 'Alt text for image 3' }),
    ).toHaveValue('A freshly baked tart on a plate');

    const unauthenticated = await request.newContext({ baseURL });
    const denied = await unauthenticated.post(
      `/admin/catalogue/images/${slug}/`,
      {
        headers: { origin: baseURL ?? '' },
        maxRedirects: 0,
        multipart: {
          image: {
            name: 'script.png',
            mimeType: 'image/png',
            buffer: Buffer.from('<script>bad</script>'),
          },
          alt: 'Synthetic unsafe image',
        },
      },
    );
    expect(denied.status()).toBe(303);
    expect(denied.headers()['location']).toBe('/admin/sign-in/');
    await unauthenticated.dispose();

    const invalid = await page.request.post(
      `/admin/catalogue/images/${slug}/`,
      {
        headers: { origin: baseURL ?? '' },
        multipart: {
          image: {
            name: 'script.png',
            mimeType: 'image/png',
            buffer: Buffer.from('<script>bad</script>'),
          },
          alt: 'Synthetic unsafe image',
        },
      },
    );
    expect(invalid.status()).toBe(415);

    await page.getByRole('button', { name: 'Move up' }).last().focus();
    await page.keyboard.press('Enter');
    await expect(
      page.getByText(
        'Image moved to position 2. Save image changes to apply it.',
      ),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Move up' }).nth(1).click();
    await page.getByRole('button', { name: 'Save image changes' }).click();
    await expect(page).toHaveURL(new RegExp(`${slug}/images/\\?saved=1`));
    await expect(page.getByText('Product image changes saved.')).toBeVisible();
    await expect(page.getByText('Image 1 · First image shown')).toBeVisible();

    const [product] = await db
      .select()
      .from(products)
      .where(eq(products.slug, slug));
    const savedImages = product?.images;
    expect(Array.isArray(savedImages)).toBe(true);
    if (!Array.isArray(savedImages))
      throw new Error('The uploaded image metadata was not saved.');
    const uploaded = savedImages.find(
      (
        image,
      ): image is { src: string; alt: string; width: number; height: number } =>
        typeof image === 'object' &&
        image !== null &&
        'src' in image &&
        typeof image.src === 'string' &&
        image.src.startsWith('/product-images/'),
    );
    expect(uploaded?.src).toMatch(/^\/product-images\/[a-f0-9-]{36}\.webp$/);
    expect(savedImages[0]).toMatchObject({
      alt: 'A freshly baked tart on a plate',
    });
    const productPage = await page.request.get(productRoute);
    expect(productPage.status()).toBe(200);
    await page.goto(productRoute);
    await expect(page.locator('.gallery-main')).toHaveAttribute(
      'alt',
      'A freshly baked tart on a plate',
    );
    if (!uploaded) throw new Error('The uploaded image URL was not saved.');
    const uploadedResponse = await page.request.get(uploaded.src);
    expect(uploadedResponse.status()).toBe(200);
    expect(uploadedResponse.headers()['content-type']).toBe('image/webp');
    await page.goto(route);
    await page.getByRole('button', { name: 'Remove image 1' }).click();
    await page.getByRole('button', { name: 'Save image changes' }).click();
    await expect(page).toHaveURL(new RegExp(`${slug}/images/\\?saved=1`));
    expect((await page.request.get(uploaded.src)).status()).toBe(404);

    await db.insert(products).values({
      slug: emptySlug,
      name: 'Synthetic empty image fixture',
      categoryId: 'cookies',
      description: 'An empty gallery used during browser verification.',
      images: [],
    });
    await page.goto(`/admin/catalogue/products/${emptySlug}/images/`);
    await expect(
      page.getByText(
        'No product images yet. Upload an image to add it to this gallery.',
      ),
    ).toBeVisible();
    await page.screenshot({
      path: info.outputPath('product-images-empty-390.png'),
      fullPage: true,
    });
    await page.locator('input[type="file"]').setInputFiles({
      name: 'not-an-image.png',
      mimeType: 'image/png',
      buffer: Buffer.from('<script>not an image</script>'),
    });
    await page
      .getByLabel('Image alt text')
      .fill('A test file with invalid image content');
    await page.getByRole('button', { name: 'Upload image' }).click();
    await expect(
      page.getByText('Use a valid JPEG, PNG or WebP image.'),
    ).toBeVisible();
    await expect(page.getByLabel('Image feedback')).toBeFocused();
    expect(errors).toEqual([]);
  } finally {
    const [product] = await db
      .select()
      .from(products)
      .where(eq(products.slug, slug));
    if (Array.isArray(product?.images)) {
      for (const image of product.images) {
        if (
          typeof image === 'object' &&
          image !== null &&
          'src' in image &&
          typeof image.src === 'string'
        ) {
          const key = image.src.match(
            /^\/product-images\/([a-f0-9-]{36})\.webp$/,
          )?.[1];
          if (key) await createLocalProductImageStorage().remove(key);
        }
      }
    }
    try {
      await db.delete(catalogueAudit).where(eq(catalogueAudit.entityId, slug));
      await db.delete(products).where(eq(products.slug, emptySlug));
      await db
        .delete(catalogueAudit)
        .where(eq(catalogueAudit.entityId, emptySlug));
      await db.delete(variants).where(eq(variants.productSlug, slug));
      await db.delete(products).where(eq(products.slug, slug));
      await db.delete(identity_users).where(eq(identity_users.email, email));
      await db
        .delete(identity_rate_limits)
        .where(eq(identity_rate_limits.key, '127.0.0.1|/sign-in/email'));
    } finally {
      await db.$client.end();
    }
  }
});
