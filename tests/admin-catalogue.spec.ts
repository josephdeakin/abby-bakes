import { randomBytes } from 'node:crypto';
import AxeBuilder from '@axe-core/playwright';
import {
  expect,
  test,
  type Locator,
  type Page,
  type TestInfo,
} from '@playwright/test';
import { eq, inArray } from 'drizzle-orm';
import {
  catalogueAudit,
  categories,
  products,
  variants,
} from '../src/modules/catalogue/schema';
import { provisionAdmin } from '../src/modules/identity/provision.server';
import {
  identity_rate_limits,
  identity_users,
} from '../src/modules/identity/schema';
import { connectTestDatabase } from './test-database';

const widths = [320, 375, 390, 768, 1024, 1440];

async function captureLayouts(page: Page, info: TestInfo, name: string) {
  await expect(page.locator('astro-island[ssr]')).toHaveCount(0);
  for (const width of widths) {
    await page.setViewportSize({ width, height: 820 });
    const layout = await page.evaluate(() => ({
      width: document.documentElement.scrollWidth,
      targets: Array.from(
        document.querySelectorAll(
          'main :is(button, a, input:not([type="hidden"]), textarea)',
        ),
      )
        .filter((element) => element.getClientRects().length > 0)
        .map((element) => ({
          name: element.textContent?.trim() || element.getAttribute('name'),
          height: element.getBoundingClientRect().height,
        })),
    }));
    expect(layout.width, `${name} at ${width}px`).toBe(width);
    for (const target of layout.targets) {
      expect(target.height, String(target.name)).toBeGreaterThanOrEqual(44);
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
      path: info.outputPath(`${name}-${width}.png`),
      fullPage: true,
    });
  }
  await page.setViewportSize({ width: 390, height: 844 });
}

async function submitAndReload(page: Page, button: Locator) {
  await Promise.all([
    page.waitForEvent('framenavigated', {
      predicate: (frame) => frame === page.mainFrame(),
    }),
    button.click(),
  ]);
}

async function choose(page: Page, label: string, option: string) {
  await page.getByRole('combobox', { name: label }).press('Enter');
  await page.getByRole('option', { name: option, exact: true }).click();
}

test('an administrator manages the demo catalogue on mobile', async ({
  page,
}, info) => {
  test.setTimeout(90_000);
  const db = await connectTestDatabase();
  const unique = randomBytes(6).toString('hex');
  const categoryId = `test-category-${unique}`;
  const slug = `test-bake-${unique}`;
  const email = `catalogue-${unique}@example.test`;
  const password = randomBytes(24).toString('hex');
  const categoryName = 'Weekend bakes';
  const productName = 'Test brownie box';
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    const expectedRejection =
      message.location().url.endsWith('/admin/catalogue/change/') &&
      /^Failed to load resource: the server responded with a status of (400|409)\b/.test(
        message.text(),
      );
    if (message.type() === 'error' && !expectedRejection)
      errors.push(message.text());
  });
  await page.emulateMedia({ reducedMotion: 'reduce' });

  try {
    await provisionAdmin(db, email, password);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/admin/sign-in/');
    await expect(page.locator('astro-island[ssr]')).toHaveCount(0);
    await page.getByLabel('Email address').fill(email);
    await page.getByLabel('Password').fill(password);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page).toHaveURL(/\/admin\/$/);
    await page.getByRole('button', { name: 'Open navigation' }).click();
    await page
      .getByRole('dialog', { name: 'Navigation' })
      .getByRole('link', { name: 'Catalogue' })
      .click();
    await captureLayouts(page, info, 'catalogue');
    await page.getByRole('link', { name: 'Manage categories' }).click();
    await captureLayouts(page, info, 'categories');
    await expect(page.locator('astro-island[ssr]')).toHaveCount(0);

    await page.getByLabel('Category name').fill(categoryName);
    await page.getByLabel('Category ID').fill(categoryId);
    await page.getByRole('button', { name: 'Create category' }).click();
    await expect(
      page.getByText('Changes saved', { exact: true }),
    ).toBeVisible();
    await page.getByRole('link', { name: categoryName }).click();
    await expect(page.locator('astro-island[ssr]')).toHaveCount(0);
    await page.getByLabel('Category name').fill('Weekend treats');
    await page.getByRole('button', { name: 'Save category' }).click();
    await expect(
      page.getByRole('link', { name: 'Weekend treats' }),
    ).toBeVisible();

    await page.getByRole('link', { name: 'Back to catalogue' }).click();
    await page.getByRole('link', { name: 'New product' }).click();
    await captureLayouts(page, info, 'new-product');
    await expect(page.locator('astro-island[ssr]')).toHaveCount(0);
    await page.getByLabel('Product name').fill(productName);
    await page.getByLabel('Product ID').fill(slug);
    await choose(page, 'Category', 'Weekend treats');
    await page
      .getByLabel('Description', { exact: false })
      .fill('A sample box for the demo shop.');
    await page.getByRole('button', { name: 'Create draft' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      productName,
    );
    await expect(
      page.getByText('Changes saved', { exact: true }),
    ).toBeVisible();

    await page.getByLabel('Product name').fill('Test fudge brownie box');
    await page.getByRole('button', { name: 'Save product details' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'Test fudge brownie box',
    );
    expect((await page.request.get(`/shop/${slug}/`)).status()).toBe(404);
    await expect(page.locator('astro-island[ssr]')).toHaveCount(0);
    const newVariant = page.getByRole('form', { name: 'New variant' });
    await newVariant.getByLabel('Variant ID').fill('four');
    await newVariant.getByLabel('Variant name').fill('Box of 4');
    await page.keyboard.press('Tab');
    await expect(newVariant.getByLabel('Price in GBP')).toBeFocused();
    await newVariant.getByLabel('Price in GBP').fill('12.345');
    await newVariant.getByRole('button', { name: 'Add variant' }).click();
    const feedback = newVariant.getByRole('region', {
      name: 'Catalogue feedback',
    });
    await expect(feedback).toContainText('Enter a GBP price such as 12.50.');
    await expect(feedback).toBeFocused();
    let releaseSave = () => {};
    const blockedSave = new Promise<void>((resolve) => {
      releaseSave = resolve;
    });
    await page.route('**/admin/catalogue/change/', async (route) => {
      await blockedSave;
      await route.continue();
    });
    await newVariant.getByLabel('Price in GBP').fill('12.50');
    await newVariant.getByRole('button', { name: 'Add variant' }).click();
    try {
      await expect(newVariant).toHaveAttribute('aria-busy', 'true');
      await expect(
        newVariant.getByRole('button', { name: 'Saving…' }),
      ).toBeVisible();
      await page.screenshot({
        path: info.outputPath('variant-saving-390.png'),
        fullPage: true,
      });
    } finally {
      releaseSave();
    }

    const existingVariant = page.getByRole('form', { name: 'Edit Box of 4' });
    await expect(existingVariant.getByLabel('Price in GBP')).toHaveValue(
      '12.50',
    );
    await page.unroute('**/admin/catalogue/change/');
    await expect(page.locator('astro-island[ssr]')).toHaveCount(0);
    await existingVariant.getByLabel('Price in GBP').fill('14.25');
    await existingVariant
      .getByRole('combobox', { name: 'Availability' })
      .click();
    await page.getByRole('option', { name: 'Sold out', exact: true }).click();
    await submitAndReload(
      page,
      existingVariant.getByRole('button', { name: 'Save variant' }),
    );
    await expect(existingVariant.getByLabel('Price in GBP')).toHaveValue(
      '14.25',
    );
    const [variant] = await db
      .select()
      .from(variants)
      .where(eq(variants.productSlug, slug));
    expect(variant).toMatchObject({
      id: 'four',
      price: 1425,
      availability: 'sold-out',
    });

    await expect(page.locator('astro-island[ssr]')).toHaveCount(0);
    await page.getByRole('button', { name: 'Publish to demo shop' }).click();
    await expect(
      page.getByRole('region', { name: 'Catalogue feedback' }),
    ).toContainText('Choose a demo gallery before publishing.');
    await choose(page, 'Demo gallery', 'Double Chocolate Brownies');
    await submitAndReload(
      page,
      page.getByRole('button', { name: 'Save product details' }),
    );
    await expect(page.locator('astro-island[ssr]')).toHaveCount(0);
    await page.getByRole('button', { name: 'Publish to demo shop' }).click();
    await expect(
      page.getByText('Published in demo shop', { exact: true }),
    ).toBeVisible();
    await captureLayouts(page, info, 'product');

    const shop = await page.context().newPage();
    await shop.goto(`/shop/${slug}/`);
    await expect(
      shop.getByRole('heading', { name: 'Test fudge brownie box' }),
    ).toBeVisible();
    await expect(shop.locator('.buy-price')).toContainText('£14.25');
    await expect(shop.getByRole('button', { name: 'Sold out' })).toBeDisabled();
    await existingVariant.getByLabel('Price in GBP').fill('15.00');
    await submitAndReload(
      page,
      existingVariant.getByRole('button', { name: 'Save variant' }),
    );
    await shop.reload();
    await expect(shop.locator('.buy-price')).toContainText('£15.00');
    await shop.close();

    await page.getByRole('button', { name: 'Archive variant' }).click();
    await expect(
      page.getByRole('region', { name: 'Catalogue feedback' }),
    ).toContainText('A published product needs at least one active variant.');
    await page.getByRole('button', { name: 'Return to draft' }).click();
    await expect(page.getByText('Draft', { exact: true })).toBeVisible();
    expect((await page.request.get(`/shop/${slug}/`)).status()).toBe(404);

    await page.getByRole('button', { name: 'Archive variant' }).click();
    await expect(
      page.getByRole('button', { name: 'Restore variant' }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Restore variant' }).click();
    await expect(
      page.getByRole('form', { name: 'Edit Box of 4' }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Publish to demo shop' }).click();
    await expect(
      page.getByText('Published in demo shop', { exact: true }),
    ).toBeVisible();
    expect((await page.request.get(`/shop/${slug}/`)).status()).toBe(200);
    await page.getByRole('button', { name: 'Archive product' }).click();
    await expect(
      page.getByRole('button', { name: 'Restore as draft' }),
    ).toBeVisible();
    expect((await page.request.get(`/shop/${slug}/`)).status()).toBe(404);
    const [archivedProduct] = await db
      .select()
      .from(products)
      .where(eq(products.slug, slug));
    expect(archivedProduct).toMatchObject({ archived: true, published: false });
    await page.getByRole('button', { name: 'Restore as draft' }).click();
    await expect(page.getByText('Draft', { exact: true })).toBeVisible();
    expect((await page.request.get(`/shop/${slug}/`)).status()).toBe(404);
    await page.getByRole('button', { name: 'Archive product' }).click();
    await expect(
      page.getByRole('button', { name: 'Restore as draft' }),
    ).toBeVisible();

    await page.goto(`/admin/catalogue/categories/?category=${categoryId}`);
    await expect(page.locator('astro-island[ssr]')).toHaveCount(0);
    await page.getByRole('button', { name: 'Archive category' }).click();
    await expect(
      page.getByText('Changes saved', { exact: true }),
    ).toBeVisible();
    await page.getByRole('link', { name: 'Weekend treats' }).click();
    await page.getByRole('button', { name: 'Restore category' }).click();
    await expect(
      page.getByText('Changes saved', { exact: true }),
    ).toBeVisible();

    const history = await db
      .select({ operation: catalogueAudit.operation })
      .from(catalogueAudit)
      .where(
        inArray(catalogueAudit.entityId, [categoryId, slug, `${slug}/four`]),
      )
      .orderBy(catalogueAudit.id);
    expect(history.map(({ operation }) => operation)).toEqual([
      'create-category',
      'rename-category',
      'create-product',
      'edit-product',
      'create-variant',
      'edit-variant',
      'edit-product',
      'publish-product',
      'edit-variant',
      'unpublish-product',
      'archive-variant',
      'restore-variant',
      'publish-product',
      'archive-product',
      'restore-product',
      'archive-product',
      'archive-category',
      'restore-category',
    ]);
    expect(errors).toEqual([]);
  } finally {
    try {
      await db.delete(variants).where(eq(variants.productSlug, slug));
      await db.delete(products).where(eq(products.slug, slug));
      await db.delete(categories).where(eq(categories.id, categoryId));
      await db
        .delete(catalogueAudit)
        .where(
          inArray(catalogueAudit.entityId, [categoryId, slug, `${slug}/four`]),
        );
      await db.delete(identity_users).where(eq(identity_users.email, email));
      await db
        .delete(identity_rate_limits)
        .where(eq(identity_rate_limits.key, '127.0.0.1|/sign-in/email'));
    } finally {
      await db.$client.end();
    }
  }
});
