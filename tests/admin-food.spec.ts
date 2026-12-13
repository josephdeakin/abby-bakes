import { randomBytes } from 'node:crypto';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { eq } from 'drizzle-orm';
import { demoProducts } from '../src/modules/catalogue/demo-data.server';
import {
  catalogueAudit,
  foodInformation,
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

async function captureEditor(page: Page, info: TestInfo) {
  for (const width of widths) {
    await page.setViewportSize({ width, height: 844 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(width);
    const targets = page
      .locator('main :is(button, a, .astryx-checkbox-input, .admin-field)')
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
      path: info.outputPath(`food-editor-${width}.png`),
      fullPage: true,
    });
  }
  await page.setViewportSize({ width: 390, height: 844 });
}

test('mobile food declarations require approval and edits withdraw it from the shop', async ({
  page,
  baseURL,
}, info) => {
  test.setTimeout(75_000);
  const db = await connectTestDatabase();
  const slug = `food-fixture-${randomBytes(6).toString('hex')}`;
  const email = `${slug}@example.test`;
  const password = randomBytes(24).toString('hex');
  const ingredients = 'Synthetic test-only declaration: wheat flour and milk.';
  const source = 'TEST-SPEC-ONLY-001';
  const productPath = `/shop/${slug}/`;
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await page.emulateMedia({ reducedMotion: 'reduce' });

  try {
    await db.transaction(async (tx) => {
      await tx.insert(products).values({
        slug,
        name: 'Synthetic food information fixture',
        description: 'A product created during browser verification.',
        categoryId: 'cookies',
        images: demoProducts[0].images,
        published: true,
      });
      await tx.insert(variants).values({
        productSlug: slug,
        id: 'four',
        name: 'Box of 4',
        price: 1200,
        availability: 'available',
      });
    });
    await provisionAdmin(db, email, password);
    const postLive = () =>
      page.request.post('/checkout/', {
        headers: { origin: baseURL ?? '' },
        form: { productSlug: slug, approved: 'true' },
      });
    expect((await postLive()).status()).toBe(409);

    const shopper = await page.context().newPage();
    await shopper.goto(productPath);
    await expect(
      shopper.getByText(
        'Ingredient and allergen information is awaiting verification.',
      ),
    ).toBeVisible();

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/admin/sign-in/');
    await expect(page.locator('astro-island[ssr]')).toHaveCount(0);
    await page.getByLabel('Email address').fill(email);
    await page.getByLabel('Password').fill(password);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page).toHaveURL(/\/admin\/$/);
    await page.goto(`/admin/catalogue/products/${slug}/`);
    await expect(
      page.getByText('Food information awaiting verification'),
    ).toBeVisible();
    await page.getByRole('link', { name: 'View food information' }).click();
    await expect(
      page.getByRole('heading', { name: 'Food information', level: 1 }),
    ).toBeVisible();
    await expect(page.locator('astro-island[ssr]')).toHaveCount(0);
    await captureEditor(page, info);

    const editor = page.getByRole('form', { name: 'Food information editor' });
    await editor.getByLabel('Ingredients', { exact: true }).fill(ingredients);
    await page.keyboard.press('Tab');
    await expect(editor.getByLabel('Source reference')).toBeFocused();
    await editor.getByLabel('Source reference').fill(source);
    const contains = editor.getByRole('group', {
      name: 'Contains',
      exact: true,
    });
    await contains
      .getByRole('checkbox', { name: 'Cereals containing gluten' })
      .press('Space');
    await contains
      .getByRole('textbox', { name: 'Specific cereals' })
      .fill('wheat');
    await contains.getByRole('checkbox', { name: 'Milk', exact: true }).check();
    const precautionary = editor.getByRole('group', {
      name: 'May contain',
      exact: true,
    });
    await precautionary
      .getByRole('checkbox', { name: 'Tree nuts', exact: true })
      .check();
    await precautionary
      .getByRole('textbox', { name: 'Specific tree nuts' })
      .fill('walnuts');
    await editor.getByRole('button', { name: 'Save food information' }).click();

    const approval = page.getByRole('form', {
      name: 'Food information approval',
    });
    await expect(approval).toBeVisible();
    await shopper.reload();
    await expect(
      shopper.getByText(
        'Ingredient and allergen information is awaiting verification.',
      ),
    ).toBeVisible();
    await expect(shopper.getByText(ingredients, { exact: true })).toHaveCount(
      0,
    );
    await expect(page.locator('astro-island[ssr]')).toHaveCount(0);

    await approval.getByRole('checkbox').check();
    await approval
      .getByRole('button', { name: 'Approve food information' })
      .click();
    await expect(
      page.getByText('Food information approved', { exact: true }),
    ).toBeVisible();
    expect((await postLive()).status()).toBe(403);

    await shopper.reload();
    await shopper
      .locator('summary')
      .getByText('Ingredients', { exact: true })
      .click();
    await shopper
      .locator('summary')
      .getByText('Allergens', { exact: true })
      .click();
    await expect(shopper.getByText(ingredients, { exact: true })).toBeVisible();
    await expect(
      shopper.getByText(/Cereals containing gluten \(wheat\); Milk/),
    ).toBeVisible();
    await expect(shopper.getByText(/Tree nuts \(walnuts\)/)).toBeVisible();
    await expect(shopper.getByText(source, { exact: false })).toHaveCount(0);
    for (const width of [390, 1440]) {
      await shopper.setViewportSize({ width, height: 844 });
      await shopper.screenshot({
        path: info.outputPath(`verified-product-${width}.png`),
        fullPage: true,
      });
    }

    await expect(page.locator('astro-island[ssr]')).toHaveCount(0);
    await editor.getByLabel('Source reference').fill('TEST-SPEC-ONLY-002');
    await editor.getByRole('button', { name: 'Save food information' }).click();
    await expect(
      page.getByText('Food information awaiting verification'),
    ).toBeVisible();
    expect((await postLive()).status()).toBe(409);
    await shopper.reload();
    await expect(
      shopper.getByText(
        'Ingredient and allergen information is awaiting verification.',
      ),
    ).toBeVisible();
    await expect(shopper.getByText(ingredients, { exact: true })).toHaveCount(
      0,
    );
    await shopper.close();
    expect(errors).toEqual([]);
  } finally {
    try {
      await db
        .delete(foodInformation)
        .where(eq(foodInformation.productSlug, slug));
      await db.delete(variants).where(eq(variants.productSlug, slug));
      await db.delete(products).where(eq(products.slug, slug));
      await db.delete(catalogueAudit).where(eq(catalogueAudit.entityId, slug));
      await db.delete(identity_users).where(eq(identity_users.email, email));
      await db
        .delete(identity_rate_limits)
        .where(eq(identity_rate_limits.key, '127.0.0.1|/sign-in/email'));
    } finally {
      await db.$client.end();
    }
  }
});
