import { createHash, randomBytes, randomUUID } from 'node:crypto';
import AxeBuilder from '@axe-core/playwright';
import { eq } from 'drizzle-orm';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { commerceOrders } from '../src/modules/orders/schema';
import { businessSettings } from '../src/modules/settings/schema';
import {
  productionCapacityAudit,
  productionDailyCapacity,
} from '../src/modules/production/schema';
import { provisionAdmin } from '../src/modules/identity/provision.server';
import {
  identity_rate_limits,
  identity_users,
} from '../src/modules/identity/schema';
import type { OrderSnapshot } from '../src/modules/orders/shared';
import { connectTestDatabase } from './test-database';

const widths = [320, 375, 390, 768, 1024, 1440];

async function inspect(page: Page, info: TestInfo, prefix = 'production') {
  for (const width of widths) {
    await page.setViewportSize({ width, height: 844 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(width);
    for (const target of await page
      .getByRole('main')
      .locator('button, a, input:not([type="hidden"])')
      .all()) {
      if (!(await target.isVisible())) continue;
      expect((await target.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    }
    const accessibility = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(accessibility.violations.map(({ id }) => id)).toEqual([]);
    await page.screenshot({
      path: info.outputPath(`${prefix}-${width}.png`),
      fullPage: true,
    });
  }
}

test('administrator reviews a daily production worksheet on mobile and desktop', async ({
  page,
}, info) => {
  test.setTimeout(60_000);
  const db = await connectTestDatabase();
  const email = `production-${randomUUID()}@example.test`;
  const password = randomBytes(24).toString('hex');
  const orderId = randomUUID();
  const businessDate = '2027-01-15';
  const [previousSettings] = await db.select().from(businessSettings);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  const snapshot: OrderSnapshot = {
    customer: {
      name: 'Production worksheet buyer',
      email: 'production-worksheet@example.test',
      phone: '',
      fulfilment: 'collection',
    },
    lines: [
      {
        slug: 'chocolate-chunk-cookies',
        variantId: 'four',
        productName: 'Chocolate Chunk Cookies',
        variantName: 'Box of 4',
        quantity: 3,
        unitPricePence: 1200,
        lineTotalPence: 3600,
      },
    ],
    itemsSubtotalPence: 3600,
    fulfilment: {
      methodId: 'collection',
      name: 'Local collection',
      feePence: 0,
      businessDate,
      localStart: '10:00',
      localEnd: '12:00',
      startsAt: `${businessDate}T10:00:00.000Z`,
      endsAt: `${businessDate}T12:00:00.000Z`,
    },
    totalPence: 3600,
  };

  try {
    await db.delete(identity_rate_limits);
    expect(await provisionAdmin(db, email, password)).toBe(true);
    await db.insert(commerceOrders).values({
      id: orderId,
      reference: `AB-TEST-${randomBytes(4).toString('hex').toUpperCase()}`,
      quoteId: randomUUID(),
      allocationId: randomUUID(),
      confirmationTokenHash: createHash('sha256')
        .update(randomBytes(32))
        .digest('hex'),
      status: 'accepted',
      paymentStatus: 'unpaid',
      snapshot,
    });

    await page.goto('/admin/sign-in/');
    await expect(page.locator('astro-island[ssr]')).toHaveCount(0);
    await page.getByLabel('Email address').fill(email);
    await page.getByLabel('Password').fill(password);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page).toHaveURL(/\/admin\/$/);
    await page.goto('/admin/production/');
    await page.getByLabel('Production date').fill(businessDate);
    await page.getByLabel('Production date').press('Enter');
    await expect(page).toHaveURL(new RegExp(`date=${businessDate}`));
    await expect(
      page.getByRole('heading', { name: 'Production', level: 1 }),
    ).toBeVisible();
    await expect(
      page.getByText('3 ordered units across 1 product variants'),
    ).toBeVisible();
    await expect(page.getByRole('table')).toContainText(
      'Chocolate Chunk Cookies',
    );
    await expect(page.getByRole('table')).toContainText('Box of 4');
    await expect(page.getByRole('table')).toContainText('3');
    await expect(page.getByRole('main')).toContainText(
      'not a recipe yield or a confirmed capacity measure',
    );
    await inspect(page, info);

    await page.getByLabel('Maximum ordered units for this date').fill('10');
    await page.getByLabel('Maximum ordered units for this date').press('Tab');
    await page
      .getByRole('button', { name: 'Save demonstration limit' })
      .press('Enter');
    await expect(page).toHaveURL(
      new RegExp(`date=${businessDate}.*capacity=saved`),
    );
    await expect(page.getByRole('main')).toContainText(
      '0 reserved · 0 confirmed · 10 available',
    );

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/admin/production/?date=2027-01-16');
    await expect(
      page.getByText('0 ordered units across 0 product variants'),
    ).toBeVisible();
    await expect(
      page
        .getByLabel('Production list')
        .getByText('No accepted orders are scheduled for this date.'),
    ).toBeVisible();
    await page.goto('/admin/production/?date=2027-02-30');
    await expect(
      page.getByText('Choose a valid production date.'),
    ).toBeVisible();

    await page.goto('/admin/settings/');
    await expect(
      page.getByRole('heading', { name: 'Business settings' }),
    ).toBeVisible();
    await inspect(page, info, 'business-settings');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByLabel('Contact email').fill('verified@example.test');
    await page
      .getByLabel('Preview storefront is available')
      .selectOption('false');
    await page.getByRole('button', { name: 'Save business settings' }).click();
    await expect(
      page.getByRole('status').filter({ hasText: 'Changes saved' }),
    ).toBeVisible();
    await page.goto('/');
    await expect(
      page.getByRole('status').filter({ hasText: 'checkout is paused' }),
    ).toBeVisible();
    await expect(
      page.getByRole('link', { name: 'Email verified@example.test' }),
    ).toHaveAttribute('href', 'mailto:verified@example.test');
    const quote = await page.request.post('/api/basket/quote/', {
      data: { action: 'quote', lines: [] },
    });
    expect(quote.status()).toBe(409);
    expect(errors).toEqual([]);
  } finally {
    if (previousSettings) {
      await db.update(businessSettings).set(previousSettings);
    } else {
      await db.delete(businessSettings);
    }
    await db.delete(commerceOrders).where(eq(commerceOrders.id, orderId));
    await db
      .delete(productionCapacityAudit)
      .where(eq(productionCapacityAudit.businessDate, businessDate));
    await db
      .delete(productionDailyCapacity)
      .where(eq(productionDailyCapacity.businessDate, businessDate));
    await db.delete(identity_users).where(eq(identity_users.email, email));
    await db.$client.end();
  }
});
