import { randomBytes, randomUUID } from 'node:crypto';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { eq, sql } from 'drizzle-orm';
import { basketQuotes } from '../src/modules/basket/schema';
import { commerceOrders } from '../src/modules/orders/schema';
import { fulfilmentAllocations } from '../src/modules/fulfilment/schema';
import { productionCapacityAllocations } from '../src/modules/production/schema';
import { releaseProductionCapacityInTransaction } from '../src/modules/production/server';
import { releaseFulfilmentSlotInTransaction } from '../src/modules/fulfilment/schedule.server';
import { provisionAdmin } from '../src/modules/identity/provision.server';
import { identity_users } from '../src/modules/identity/schema';
import { connectTestDatabase } from './test-database';

const widths = [320, 375, 390, 768, 1024, 1440];

async function inspect(page: Page, info: TestInfo, name: string) {
  await expect(page.locator('astro-island[ssr]')).toHaveCount(0);
  for (const width of widths) {
    await page.setViewportSize({ width, height: 844 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
      `${name} at ${width}px`,
    ).toBe(width);
    for (const target of await page
      .getByRole('main')
      .locator(':is(button, a, input:not([type="hidden"]), textarea, select)')
      .all()) {
      if (!(await target.isVisible())) continue;
      expect(
        (await target.boundingBox())?.height,
        `${name} target`,
      ).toBeGreaterThanOrEqual(44);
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

test('administrator filters, notes and cancels a sample order on mobile', async ({
  page,
}, info) => {
  test.setTimeout(90_000);
  const db = await connectTestDatabase();
  const adminEmail = `orders-${randomUUID()}@example.test`;
  const password = randomBytes(24).toString('hex');
  let orderId: string | undefined;
  let quoteId: string | undefined;
  let allocationId: string | undefined;
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await page.emulateMedia({ reducedMotion: 'reduce' });

  try {
    await provisionAdmin(db, adminEmail, password);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/shop/chocolate-chunk-cookies/');
    await page.getByLabel('Box size').selectOption('four');
    await page.getByRole('button', { name: 'Add to basket' }).click();
    await page.getByRole('link', { name: /Basket, 1 item/ }).click();
    await page.getByRole('link', { name: 'Go to checkout' }).click();
    await page.getByRole('radio', { name: 'Local collection' }).check();
    await page.getByLabel('Full name').fill('Admin workflow buyer');
    await page.getByLabel('Email address').fill('admin-workflow@example.test');
    await page.getByRole('button', { name: 'Place sample order' }).click();
    await expect(page).toHaveURL(/\/order\/confirmation\//);
    const reference = await page.getByText(/AB-TEST-[A-F0-9]{8}/).textContent();
    if (!reference)
      throw new Error('Checkout did not return an order reference.');

    await page.goto('/admin/sign-in/');
    await page.getByLabel('Email address').fill(adminEmail);
    await page.getByLabel('Password').fill(password);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page).toHaveURL(/\/admin\/$/);
    await page.getByRole('button', { name: 'Open navigation' }).click();
    await page
      .getByRole('dialog', { name: 'Navigation' })
      .getByRole('link', { name: 'Orders' })
      .click();
    await expect(
      page.getByRole('heading', { name: 'Orders', level: 1 }),
    ).toBeVisible();
    await inspect(page, info, 'admin-orders-list');

    await page.goto('/admin/orders/?status=completed');
    await expect(
      page.getByText('No orders match these filters.'),
    ).toBeVisible();
    await page.goto('/admin/orders/?status=invalid');
    await expect(
      page.getByText(
        'The filters were invalid. Review the date range and try again.',
      ),
    ).toBeVisible();
    await page.goto('/admin/orders/');

    await page.getByLabel('Search orders').fill(reference);
    await page.getByRole('button', { name: 'Filter orders' }).click();
    await expect(
      page.getByRole('link', { name: new RegExp(reference) }),
    ).toBeVisible();
    await page.getByRole('link', { name: new RegExp(reference) }).click();
    await expect(
      page.getByRole('heading', { name: `Order ${reference}`, level: 1 }),
    ).toBeVisible();
    await inspect(page, info, 'admin-order-detail');

    const noteField = page.getByLabel('Add an internal note');
    await noteField.fill('Confirm the collection time with the customer.');
    await noteField.press('Tab');
    const saveNote = page.getByRole('button', { name: 'Save note' });
    await expect(saveNote).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(
      page.getByText('Confirm the collection time with the customer.'),
    ).toBeVisible();
    page.once('dialog', (dialog) => dialog.accept());
    await page.getByRole('button', { name: 'Cancel order' }).click();
    await expect(
      page.getByText(
        'This order is closed. No further status changes are available.',
      ),
    ).toBeVisible();
    await expect(page.getByRole('main')).toContainText('Cancelled');
    await expect(
      page.getByText('Confirm the collection time with the customer.'),
    ).toBeVisible();
    expect(errors).toEqual([]);

    const [saved] = await db
      .select()
      .from(commerceOrders)
      .where(eq(commerceOrders.reference, reference));
    orderId = saved?.id;
    quoteId = saved?.quoteId;
    allocationId = saved?.allocationId;
    expect(saved?.status).toBe('cancelled');
    expect(saved?.snapshot).toMatchObject({
      customer: { name: 'Admin workflow buyer' },
    });
  } finally {
    if (!orderId) {
      const [orphan] = await db
        .select()
        .from(commerceOrders)
        .where(
          sql`${commerceOrders.snapshot}->'customer'->>'email' = ${'admin-workflow@example.test'}`,
        );
      orderId = orphan?.id;
      quoteId = orphan?.quoteId;
      allocationId = orphan?.allocationId;
    }
    if (orderId) {
      await db.transaction((tx) =>
        releaseProductionCapacityInTransaction(tx, orderId!),
      );
      await db.transaction((tx) =>
        releaseFulfilmentSlotInTransaction(tx, orderId!),
      );
      await db
        .delete(productionCapacityAllocations)
        .where(eq(productionCapacityAllocations.orderId, orderId));
      await db.delete(commerceOrders).where(eq(commerceOrders.id, orderId));
      if (allocationId)
        await db
          .delete(fulfilmentAllocations)
          .where(eq(fulfilmentAllocations.id, allocationId));
      if (quoteId)
        await db.delete(basketQuotes).where(eq(basketQuotes.id, quoteId));
    }
    await db.delete(identity_users).where(eq(identity_users.email, adminEmail));
    await db.$client.end();
  }
});
