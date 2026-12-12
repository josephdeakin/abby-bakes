import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { eq } from 'drizzle-orm';
import { products, variants } from '../src/modules/catalogue/schema';
import { connectTestDatabase } from './test-database';

test('shop, adjust the basket and complete a delivery demo order', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  await page.goto('/');
  await page.getByRole('link', { name: 'Shop the bakes', exact: true }).first().click();
  await expect(page.getByRole('heading', { name: 'Shop the bakes' })).toBeVisible();

  await page.getByLabel('Category').selectOption('cookies');
  await page.getByRole('button', { name: 'Apply filters' }).click();
  await expect(page).toHaveURL(/category=cookies/);
  await expect(page.getByRole('status')).toHaveText('1 bake');
  await page.goBack();
  await expect(page.getByRole('status')).toHaveText('4 bakes');
  await page.getByLabel('Sort by').selectOption('price-desc');
  await page.getByRole('button', { name: 'Apply filters' }).click();
  await expect(page.getByRole('article').first()).toContainText('The Mixed Treat Box');

  await page.getByRole('link', { name: /Chocolate Chunk Cookies/ }).click();
  await page.getByRole('button', { name: 'Show image 2' }).press('Space');
  await expect(page.getByRole('button', { name: 'Show image 2' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('img', { name: 'Two chocolate chunk cookies on peach paper' })).toBeVisible();
  await page.getByLabel('Box size').selectOption('six');
  await expect(page.locator('.buy-price')).toContainText('£16.50');
  await page.getByRole('button', { name: 'Add to basket' }).click();
  await expect(page.getByRole('status')).toContainText('1 box added');
  await page.getByRole('link', { name: 'Basket, 1 item' }).click();
  await page.getByRole('button', { name: /Increase quantity/ }).click();
  await expect(page.locator('.summary-total')).toContainText('£33.00');

  await page.reload();
  await expect(page.getByRole('link', { name: 'Basket, 2 items' })).toBeVisible();
  await expect(page.getByText('£33.00').first()).toBeVisible();
  await page.getByRole('link', { name: 'Go to checkout' }).click();
  await page.getByRole('radio', { name: 'Local delivery' }).check();
  await page.getByRole('button', { name: 'Place demo order' }).click();
  await expect(page.getByText('Enter your full name.')).toBeVisible();
  await expect(page.getByLabel('Full name')).toBeFocused();
  await expect(page.getByText('Enter a telephone number for delivery.')).toBeVisible();

  await page.getByLabel('Full name').fill('Sample Buyer');
  await page.getByLabel('Email address').fill('demo@example.com');
  await page.getByLabel('Telephone number').fill('07000 000000');
  await page.getByLabel('Street address').fill('1 Example Street');
  await page.getByLabel('Town or city').fill('London');
  await page.getByLabel('UK postcode').fill('SW1A 1AA');
  await expect(page.locator('.summary-total')).toContainText('£36.50');
  await page.getByRole('button', { name: 'Place demo order' }).click();
  await expect(page).toHaveURL(/order\/confirmation/);
  await expect(page.getByRole('heading', { name: 'Demo order received' })).toBeVisible();
  await expect(page.getByText(/AB-DEMO-[A-F0-9]{8}/)).toBeVisible();
  await expect(page.getByText('demo@example.com')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Basket, 0 items' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Demo order received' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('mobile navigation responds to keyboard and links', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const menu = page.locator('.mobile-nav summary');
  await menu.press('Enter');
  const navigation = page.getByRole('navigation', { name: 'Mobile navigation' });
  await expect(navigation).toBeVisible();
  await navigation.getByRole('link', { name: 'Shop', exact: true }).press('Escape');
  await expect(navigation).toBeHidden();
  await expect(menu).toBeFocused();
  await menu.press('Space');
  await navigation.getByRole('link', { name: 'Shop', exact: true }).click();
  await expect(page).toHaveURL(/\/shop\/$/);
});

test('unpublished products are absent from browse pages and return a 404', async ({ page }) => {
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
        images: [{ src: '/images/cookies.webp', alt: 'Cookies', width: 512, height: 512 }],
      });
      await tx.insert(variants).values({
        productSlug: slug, id: 'four', name: 'Box of 4', price: 1200, availability: 'available',
      });
    });

    for (const route of ['/', '/shop/']) {
      await page.goto(route);
      await expect(page.getByRole('heading', { name })).toHaveCount(0);
      await expect(page.locator(`a[href="/shop/${slug}/"]`)).toHaveCount(0);
    }
    const response = await page.goto(`/shop/${slug}/`);
    expect(response?.status()).toBe(404);
    await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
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

test('handles direct confirmation, empty basket, sold out products and an empty filter', async ({ page }) => {
  await page.goto('/order/confirmation/');
  await expect(page.getByRole('heading', { name: 'No demo order found' })).toBeVisible();
  await page.goto('/basket/');
  await expect(page.getByRole('heading', { name: 'Your basket is empty' })).toBeVisible();
  await page.evaluate(() => localStorage.setItem('abby-bakes:basket:v1', JSON.stringify([
    { slug: 'unavailable-product', variantId: 'four', quantity: 1 },
  ])));
  await page.reload();
  await page.getByRole('button', { name: 'Remove unavailable items' }).click();
  await expect(page.getByRole('link', { name: 'Basket, 0 items' })).toBeVisible();
  await page.goto('/shop/raspberry-blondies/');
  await expect(page.getByRole('button', { name: 'Sold out' })).toBeDisabled();
  await page.goto('/shop/?category=missing');
  await expect(page.getByRole('heading', { name: 'No bakes found' })).toBeVisible();
  await page.getByRole('link', { name: 'Clear filters' }).click();
  await expect(page.getByRole('status')).toHaveText('4 bakes');
});

test('key storefront pages pass automated accessibility rules', async ({ page }) => {
  for (const route of ['/', '/shop/', '/shop/chocolate-chunk-cookies/', '/basket/', '/checkout/', '/order/confirmation/']) {
    await page.goto(route);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
    expect(result.violations.map(({ id, nodes }) => ({ id, targets: nodes.map(({ target }) => target) })), route).toEqual([]);
  }
});
