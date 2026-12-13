import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { eq } from 'drizzle-orm';
import { products, variants } from '../src/modules/catalogue/schema';
import { connectTestDatabase } from './test-database';

test('shop, adjust the basket and complete a persistent sample order', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await page.goto('/');
  await page
    .getByRole('link', { name: 'Shop the bakes', exact: true })
    .first()
    .click();
  await expect(
    page.getByRole('heading', { name: 'Shop the bakes' }),
  ).toBeVisible();

  await page.getByLabel('Category').selectOption('cookies');
  await page.getByRole('button', { name: 'Apply filters' }).click();
  await expect(page).toHaveURL(/category=cookies/);
  await expect(page.getByRole('status')).toHaveText('1 bake');
  await page.goBack();
  await expect(page.getByRole('status')).toHaveText('4 bakes');
  await page.getByLabel('Sort by').selectOption('price-desc');
  await page.getByRole('button', { name: 'Apply filters' }).click();
  await expect(page.getByRole('article').first()).toContainText(
    'The Mixed Treat Box',
  );

  await page.getByRole('link', { name: /Chocolate Chunk Cookies/ }).click();
  await page.getByRole('button', { name: 'Show image 2' }).press('Space');
  await expect(
    page.getByRole('button', { name: 'Show image 2' }),
  ).toHaveAttribute('aria-pressed', 'true');
  await expect(
    page.getByRole('img', {
      name: 'Two chocolate chunk cookies on peach paper',
    }),
  ).toBeVisible();
  await page.getByLabel('Box size').selectOption('six');
  await expect(page.locator('.buy-price')).toContainText('£16.50');
  await page.getByRole('button', { name: 'Add to basket' }).click();
  await expect(page.getByRole('status')).toContainText('1 box added');
  await page.getByRole('link', { name: 'Basket, 1 item' }).click();
  await page.getByRole('button', { name: /Increase quantity/ }).click();
  await expect(page.locator('.summary-total')).toContainText('£33.00');

  await page.reload();
  await expect(
    page.getByRole('link', { name: 'Basket, 2 items' }),
  ).toBeVisible();
  await expect(page.getByText('£33.00').first()).toBeVisible();
  await page.getByRole('link', { name: 'Go to checkout' }).click();
  await page.getByRole('radio', { name: 'Local collection' }).check();
  await expect(
    page.getByLabel('Choose a sample fulfilment time'),
  ).toBeEnabled();
  await page.getByRole('button', { name: 'Place sample order' }).click();
  await expect(page.getByText('Enter your full name.')).toBeVisible();
  await expect(page.getByLabel('Full name')).toBeFocused();

  await page.getByLabel('Full name').fill('Sample Buyer');
  await page.getByLabel('Email address').fill('demo@example.com');
  await expect(page.locator('.summary-total')).toContainText('£33.00');
  await page.getByRole('button', { name: 'Place sample order' }).click();
  await expect(page).toHaveURL(/order\/confirmation/);
  await expect(
    page.getByRole('heading', { name: 'Sample order saved' }),
  ).toBeVisible();
  await expect(page.getByText(/AB-TEST-[A-F0-9]{8}/)).toBeVisible();
  await expect(page.getByText('demo@example.com')).toBeVisible();
  const privateResponse = await page.request.get(
    `/api/order/confirmation/?token=${'A'.repeat(43)}`,
  );
  expect(privateResponse.status()).toBe(404);
  expect(await privateResponse.text()).not.toContain('demo@example.com');
  await expect(
    page.getByRole('link', { name: 'Basket, 0 items' }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole('heading', { name: 'Sample order saved' }),
  ).toBeVisible();
  const token = new URL(page.url()).searchParams.get('token');
  if (!token) throw new Error('Missing sample order confirmation token.');
  await page.evaluate((confirmationToken) => {
    sessionStorage.setItem(
      'abby-bakes:checkout-attempt:v1',
      JSON.stringify({
        idempotencyKey: crypto.randomUUID(),
        confirmationToken,
        stripeSessionId: 'cs_test_browser123',
      }),
    );
  }, token);
  await page.goto('/order/confirmation/?session_id=cs_test_mismatch123');
  await expect(
    page.getByRole('heading', { name: 'No sample order found' }),
  ).toBeVisible();
  await page.goto('/order/confirmation/?session_id=cs_test_browser123');
  await expect(
    page.getByRole('heading', { name: 'Payment awaiting verification' }),
  ).toBeVisible();
  const returnedOrder = await page.request.get(
    `/api/order/confirmation/?token=${encodeURIComponent(token)}`,
  );
  expect(await returnedOrder.json()).toMatchObject({ paymentStatus: 'unpaid' });
  await page.reload();
  await expect(
    page.getByRole('heading', { name: 'Payment awaiting verification' }),
  ).toBeVisible();
  expect(errors).toEqual([]);
});

test('mobile navigation responds to keyboard and links', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const menu = page.locator('.mobile-nav summary');
  await menu.press('Enter');
  const navigation = page.getByRole('navigation', {
    name: 'Mobile navigation',
  });
  await expect(navigation).toBeVisible();
  await navigation
    .getByRole('link', { name: 'Shop', exact: true })
    .press('Escape');
  await expect(navigation).toBeHidden();
  await expect(menu).toBeFocused();
  await menu.press('Space');
  await navigation.getByRole('link', { name: 'Shop', exact: true }).click();
  await expect(page).toHaveURL(/\/shop\/$/);
});

test('unpublished products are absent from browse pages and return a 404', async ({
  page,
}) => {
  const db = await connectTestDatabase();
  const slug = `test-draft-${crypto.randomUUID()}`;
  const name = 'Unpublished test bake';
  try {
    await db.transaction(async (tx) => {
      await tx.insert(products).values({
        slug,
        name,
        categoryId: 'cookies',
        description: 'Test fixture',
        images: [
          {
            src: '/images/cookies.webp',
            alt: 'Cookies',
            width: 512,
            height: 512,
          },
        ],
      });
      await tx.insert(variants).values({
        productSlug: slug,
        id: 'four',
        name: 'Box of 4',
        price: 1200,
        availability: 'available',
      });
    });

    for (const route of ['/', '/shop/']) {
      await page.goto(route);
      await expect(page.getByRole('heading', { name })).toHaveCount(0);
      await expect(page.locator(`a[href="/shop/${slug}/"]`)).toHaveCount(0);
    }
    const response = await page.goto(`/shop/${slug}/`);
    expect(response?.status()).toBe(404);
    await expect(
      page.getByRole('heading', { name: 'Page not found' }),
    ).toBeVisible();
  } finally {
    try {
      await db.transaction(async (tx) => {
        await tx.delete(variants).where(eq(variants.productSlug, slug));
        await tx.delete(products).where(eq(products.slug, slug));
      });
    } finally {
      await db.$client.end();
    }
  }
});

test('handles direct confirmation, empty basket, sold out products and an empty filter', async ({
  page,
}) => {
  await page.goto('/order/confirmation/');
  await expect(
    page.getByRole('heading', { name: 'No sample order found' }),
  ).toBeVisible();
  await page.goto('/basket/');
  await expect(
    page.getByRole('heading', { name: 'Your basket is empty' }),
  ).toBeVisible();
  await page.evaluate(() =>
    localStorage.setItem(
      'abby-bakes:basket:v1',
      JSON.stringify([
        { slug: 'unavailable-product', variantId: 'four', quantity: 1 },
      ]),
    ),
  );
  await page.reload();
  await page.getByRole('button', { name: 'Remove unavailable items' }).click();
  await expect(
    page.getByRole('link', { name: 'Basket, 0 items' }),
  ).toBeVisible();
  await page.goto('/shop/raspberry-blondies/');
  await expect(page.getByRole('button', { name: 'Sold out' })).toBeDisabled();
  await page.goto('/shop/?category=missing');
  await expect(
    page.getByRole('heading', { name: 'No bakes found' }),
  ).toBeVisible();
  await page.getByRole('link', { name: 'Clear filters' }).click();
  await expect(page.getByRole('status')).toHaveText('4 bakes');
});

test('checkout pauses for confirmation when a server price differs from the basket preview', async ({
  page,
}) => {
  const db = await connectTestDatabase();
  const slug = `quote-review-${crypto.randomUUID()}`;
  try {
    await page.setViewportSize({ width: 390, height: 844 });
    await db.insert(products).values({
      slug,
      name: 'Quote review bake',
      categoryId: 'cookies',
      description: 'Temporary checkout fixture',
      published: true,
      images: [
        {
          src: '/images/cookies.webp',
          alt: 'Cookies',
          width: 512,
          height: 512,
        },
      ],
    });
    await db.insert(variants).values({
      productSlug: slug,
      id: 'box',
      name: 'Box of 4',
      price: 1200,
      availability: 'available',
    });

    await page.goto(`/shop/${slug}/`);
    await page.getByRole('button', { name: 'Add to basket' }).click();
    await page.goto('/checkout/');
    await db
      .update(variants)
      .set({ price: 1350 })
      .where(eq(variants.productSlug, slug));
    await page.getByLabel('Full name').fill('Sample Buyer');
    await page.getByLabel('Email address').fill('demo@example.com');
    await page.getByRole('button', { name: 'Place sample order' }).click();

    const review = page.getByRole('region', { name: 'Review updated prices' });
    await expect(review).toBeVisible();
    await expect(review).toContainText('Quote review bake');
    await expect(review).toContainText('£13.50');
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(390);
    await page.setViewportSize({ width: 1440, height: 900 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(1440);
    await expect(page).toHaveURL(/\/checkout\/$/);
    await review
      .getByRole('button', { name: 'Confirm updated prices' })
      .click();
    await expect(page).toHaveURL(/order\/confirmation/);
    await expect(
      page.getByRole('heading', { name: 'Sample order saved' }),
    ).toBeVisible();
  } finally {
    try {
      await db.delete(variants).where(eq(variants.productSlug, slug));
      await db.delete(products).where(eq(products.slug, slug));
    } finally {
      await db.$client.end();
    }
  }
});

test('key storefront pages pass automated accessibility rules', async ({
  page,
}) => {
  for (const route of [
    '/',
    '/shop/',
    '/shop/chocolate-chunk-cookies/',
    '/basket/',
    '/checkout/',
    '/order/confirmation/',
  ]) {
    await page.goto(route);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const result = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(
      result.violations.map(({ id, nodes }) => ({
        id,
        targets: nodes.map(({ target }) => target),
      })),
      route,
    ).toEqual([]);
  }
});
