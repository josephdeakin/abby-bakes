import { randomBytes } from 'node:crypto';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { eq } from 'drizzle-orm';
import { fulfilmentMethods } from '../src/modules/fulfilment/schema';
import {
  identity_rate_limits,
  identity_users,
} from '../src/modules/identity/schema';
import { provisionAdmin } from '../src/modules/identity/provision.server';
import { connectTestDatabase } from './test-database';

const widths = [320, 375, 390, 768, 1024, 1440];

async function inspectSettings(page: Page, info: TestInfo) {
  await expect(page.locator('astro-island[ssr]')).toHaveCount(0);
  for (const width of widths) {
    await page.setViewportSize({ width, height: 844 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
      `fulfilment settings at ${width}px`,
    ).toBe(width);
    const controls = page.locator(
      'main :is(button, a, .astryx-checkbox-input, .admin-field)',
    );
    for (const control of await controls.all()) {
      expect((await control.boundingBox())?.height).toBeGreaterThanOrEqual(44);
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
      path: info.outputPath(`fulfilment-settings-${width}.png`),
      fullPage: true,
    });
  }
  await page.setViewportSize({ width: 390, height: 844 });
}

test('admin configures preview fulfilment and checkout applies fees and postcode eligibility', async ({
  page,
}, info) => {
  test.setTimeout(90_000);
  const db = await connectTestDatabase();
  const unique = randomBytes(6).toString('hex');
  const email = `fulfilment-${unique}@example.test`;
  const password = randomBytes(24).toString('hex');
  const [original] = await db
    .select()
    .from(fulfilmentMethods)
    .where(eq(fulfilmentMethods.id, 'local'));
  if (!original) throw new Error('Local fulfilment configuration is missing.');
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    const expectedRejection =
      message.location().url.endsWith('/api/basket/quote/') &&
      /status of 409\b/.test(message.text());
    if (message.type() === 'error' && !expectedRejection)
      errors.push(message.text());
  });
  await page.emulateMedia({ reducedMotion: 'reduce' });

  try {
    expect(await provisionAdmin(db, email, password)).toBe(true);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/admin/sign-in/');
    await expect(page.locator('astro-island[ssr]')).toHaveCount(0);
    await page.getByLabel('Email address').fill(email);
    await page.getByLabel('Password').fill(password);
    const signInResponsePromise = page.waitForResponse(
      (response) =>
        response.url().endsWith('/admin/sign-in/') &&
        response.request().method() === 'POST',
    );
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    const signInResponse = await signInResponsePromise;
    expect(signInResponse.status()).toBe(204);
    await expect(page).toHaveURL(/\/admin\/$/);
    await page.getByRole('button', { name: 'Open navigation' }).click();
    await page
      .getByRole('dialog', { name: 'Navigation' })
      .getByRole('link', { name: 'Fulfilment' })
      .click();

    await expect(
      page.getByRole('heading', { name: 'Fulfilment settings', level: 1 }),
    ).toBeVisible();
    await inspectSettings(page, info);
    await expect(page.getByLabel('Offer local delivery')).not.toBeChecked();
    await expect(page.getByLabel('Offer postage')).not.toBeChecked();
    await page.getByLabel('Offer local delivery').check();
    await page.getByLabel('Fee in pounds').nth(1).fill('4.25');
    await page
      .getByLabel('Minimum basket subtotal in pounds')
      .nth(1)
      .fill('15.00');
    await page
      .getByRole('group', { name: 'Local delivery settings' })
      .getByLabel('Eligible postcode outward codes')
      .fill('SW1A, EC1A');
    await page
      .getByRole('button', { name: 'Save fulfilment settings' })
      .click();
    await expect(page).toHaveURL(/\/admin\/fulfilment\/\?saved=1$/);
    await expect(
      page.getByRole('status').filter({ hasText: 'Changes saved' }),
    ).toBeVisible();

    const [saved] = await db
      .select()
      .from(fulfilmentMethods)
      .where(eq(fulfilmentMethods.id, 'local'));
    expect(saved).toMatchObject({
      name: 'Local delivery',
      enabled: true,
      feePence: 425,
      minimumSubtotalPence: 1500,
      eligibleOutwardCodes: ['SW1A', 'EC1A'],
      revision: original.revision + 1,
    });

    await page.goto('/shop/chocolate-chunk-cookies/');
    await page.getByLabel('Box size').selectOption('six');
    await page.getByRole('button', { name: 'Add to basket' }).click();
    await page.goto('/checkout/');
    await page.getByRole('radio', { name: /Local delivery/ }).check();
    await expect(page.locator('.summary-totals')).toContainText('£4.25');
    await expect(page.getByText(/Minimum basket £15.00/)).toBeVisible();
    await expect(page.getByText(/Available for SW1A, EC1A/)).toBeVisible();
    await page.getByLabel('Full name').fill('Sample Buyer');
    await page.getByLabel('Email address').fill('demo@example.com');
    await page.getByLabel('Telephone number').fill('07000 000000');
    await page.getByLabel('Street address').fill('Example Street');
    await page.getByLabel('Town or city').fill('London');
    await page.getByLabel('UK postcode').fill('NW1A 1AA');
    await expect(
      page.getByLabel('Choose a sample fulfilment time'),
    ).toBeEnabled();
    await page.getByRole('button', { name: 'Place sample order' }).click();
    await expect(page.getByRole('alert')).toContainText(
      'This method is not available for NW1A 1AA.',
    );

    await page.getByLabel('UK postcode').fill('SW1A 1AA');
    await page.getByRole('button', { name: 'Place sample order' }).click();
    await expect(page).toHaveURL(/order\/confirmation/);
    await expect(
      page.getByRole('heading', { name: 'Sample order saved' }),
    ).toBeVisible();
    await expect(page.locator('.summary-totals')).toContainText('£4.25');
    expect(errors).toEqual([]);
  } finally {
    try {
      await db
        .update(fulfilmentMethods)
        .set({
          name: original.name,
          enabled: original.enabled,
          feePence: original.feePence,
          minimumSubtotalPence: original.minimumSubtotalPence,
          eligibleOutwardCodes: original.eligibleOutwardCodes,
          revision: original.revision,
        })
        .where(eq(fulfilmentMethods.id, 'local'));
      await db.delete(identity_users).where(eq(identity_users.email, email));
      await db
        .delete(identity_rate_limits)
        .where(eq(identity_rate_limits.key, '127.0.0.1|/sign-in/email'));
    } finally {
      await db.$client.end();
    }
  }
});
