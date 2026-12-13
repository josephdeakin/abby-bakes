import { randomUUID } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { expect, test, vi } from 'vitest';
import {
  categories,
  products,
  variants,
} from '../src/modules/catalogue/schema';
import { basketQuotes } from '../src/modules/basket/schema';
import { fulfilmentMethods } from '../src/modules/fulfilment/schema';
import { handleBasketQuote } from '../src/modules/basket/server';
import { connectTestDatabase } from './test-database';

test('basket quotes use current prices, require confirmation for changes, and reject stale items', async () => {
  vi.stubEnv('DATABASE_URL', process.env.TEST_DATABASE_URL);
  const db = await connectTestDatabase();
  const slug = `quote-${randomUUID()}`;
  const categoryId = `quote-category-${randomUUID()}`;
  const variantId = 'small';
  const quoteIds: string[] = [];
  const post = (body: unknown) =>
    handleBasketQuote(
      new Request('https://example.test/api/basket/quote/', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      }),
    );
  const payload = (response: Response) =>
    response.json() as Promise<Record<string, any>>;

  try {
    await migrate(db, { migrationsFolder: './drizzle' });
    await db.insert(categories).values({ id: categoryId, name: 'Test bakes' });
    await db.insert(products).values({
      slug,
      name: 'Quote test bake',
      categoryId,
      description: 'Integration fixture',
      published: true,
      images: [
        { src: '/fixture.webp', alt: 'Fixture', width: 800, height: 800 },
      ],
    });
    await db.insert(variants).values({
      productSlug: slug,
      id: variantId,
      name: 'Box',
      price: 1205,
      availability: 'available',
    });

    const forged = await post({
      action: 'quote',
      lines: [{ slug, variantId, quantity: 2, price: 1 }],
      fulfilment: { methodId: 'collection', expectedFeePence: 0 },
    });
    const forgedResult = await payload(forged);
    expect(forged.status).toBe(409);
    expect(forgedResult.status).toBe('confirmation-required');
    expect(forgedResult.quote).toMatchObject({
      total: 2410,
      lines: [{ unitPrice: 1205, quantity: 2 }],
    });
    expect(forgedResult.quote.id).not.toBeUndefined();
    quoteIds.push(forgedResult.quote.id);

    const accepted = await post({
      action: 'confirm',
      quoteId: forgedResult.quote.id,
    });
    expect(accepted.status).toBe(200);
    expect(await payload(accepted)).toMatchObject({
      status: 'quoted',
      quote: { total: 2410 },
    });

    await db
      .update(variants)
      .set({ price: 1400 })
      .where(eq(variants.productSlug, slug));
    const changed = await post({
      action: 'quote',
      lines: [{ slug, variantId, quantity: 2, price: 1205 }],
      fulfilment: { methodId: 'collection', expectedFeePence: 0 },
    });
    expect(changed.status).toBe(409);
    const changedResult = await payload(changed);
    expect(changedResult).toMatchObject({
      status: 'confirmation-required',
      quote: { total: 2800, lines: [{ unitPrice: 1400 }] },
    });
    quoteIds.push(changedResult.quote.id);

    await db
      .update(variants)
      .set({ price: 1500 })
      .where(eq(variants.productSlug, slug));
    const changedAgain = await post({
      action: 'confirm',
      quoteId: changedResult.quote.id,
    });
    expect(changedAgain.status).toBe(409);
    const changedAgainResult = await payload(changedAgain);
    expect(changedAgainResult).toMatchObject({
      status: 'confirmation-required',
      quote: { total: 3000, lines: [{ unitPrice: 1500 }] },
    });
    quoteIds.push(changedAgainResult.quote.id);

    await db
      .update(variants)
      .set({ availability: 'sold-out' })
      .where(eq(variants.productSlug, slug));
    const stale = await post({
      action: 'quote',
      lines: [{ slug, variantId, quantity: 1, price: 1400 }],
      fulfilment: { methodId: 'collection', expectedFeePence: 0 },
    });
    expect(stale.status).toBe(409);
    expect(await payload(stale)).toMatchObject({
      status: 'invalid',
      invalidItems: [{ reason: 'sold-out' }],
    });

    const valid = await post({
      action: 'quote',
      lines: [{ slug, variantId, quantity: 1 }],
      fulfilment: { methodId: 'collection', expectedFeePence: 0 },
    });
    expect(valid.status).toBe(409);
    expect(await payload(valid)).toMatchObject({ status: 'invalid' });

    // Quote issuance is isolated from orders; the quote ledger is the only write.
    expect(
      await db
        .select()
        .from(basketQuotes)
        .where(inArray(basketQuotes.id, quoteIds)),
    ).toHaveLength(3);
  } finally {
    await db.delete(basketQuotes).where(inArray(basketQuotes.id, quoteIds));
    await db.delete(variants).where(eq(variants.productSlug, slug));
    await db.delete(products).where(eq(products.slug, slug));
    await db.delete(categories).where(eq(categories.id, categoryId));
    await db.$client.end();
    vi.unstubAllEnvs();
  }
});

test('expired price reviews cannot be confirmed', async () => {
  vi.stubEnv('DATABASE_URL', process.env.TEST_DATABASE_URL);
  const db = await connectTestDatabase();
  const expiredId = randomUUID();
  try {
    await migrate(db, { migrationsFolder: './drizzle' });
    await db.insert(basketQuotes).values({
      id: expiredId,
      status: 'pending',
      lines: [
        {
          slug: 'removed',
          variantId: 'small',
          productName: 'Removed',
          variantName: 'Small',
          quantity: 1,
          unitPrice: 100,
        },
      ],
      fulfilment: {
        methodId: 'collection',
        name: 'Local collection',
        feePence: 0,
      },
      itemsSubtotal: 100,
      total: 100,
      expiresAt: new Date(Date.now() - 1000),
    });
    const response = await handleBasketQuote(
      new Request('https://example.test/api/basket/quote/', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'confirm', quoteId: expiredId }),
      }),
    );
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ status: 'expired' });
  } finally {
    await db.delete(basketQuotes).where(eq(basketQuotes.id, expiredId));
    await db.$client.end();
    vi.unstubAllEnvs();
  }
});

test('basket quotes apply the enabled method fee, minimum and postcode eligibility', async () => {
  vi.stubEnv('DATABASE_URL', process.env.TEST_DATABASE_URL);
  const db = await connectTestDatabase();
  const slug = `fulfilment-quote-${randomUUID()}`;
  const categoryId = `fulfilment-category-${randomUUID()}`;
  const quoteIds: string[] = [];
  let original: typeof fulfilmentMethods.$inferSelect | undefined;
  const post = (body: unknown) =>
    handleBasketQuote(
      new Request('https://example.test/api/basket/quote/', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      }),
    );

  try {
    await migrate(db, { migrationsFolder: './drizzle' });
    [original] = await db
      .select()
      .from(fulfilmentMethods)
      .where(eq(fulfilmentMethods.id, 'local'));
    if (!original) throw new Error('Local fulfilment fixture is missing.');
    await db
      .update(fulfilmentMethods)
      .set({
        enabled: true,
        name: 'Local test delivery',
        feePence: 425,
        minimumSubtotalPence: 1000,
        eligibleOutwardCodes: ['SW1A'],
      })
      .where(eq(fulfilmentMethods.id, 'local'));
    await db.insert(categories).values({ id: categoryId, name: 'Test bakes' });
    await db.insert(products).values({
      slug,
      name: 'Fulfilment quote test bake',
      categoryId,
      description: 'Integration fixture',
      published: true,
      images: [
        { src: '/fixture.webp', alt: 'Fixture', width: 800, height: 800 },
      ],
    });
    await db.insert(variants).values({
      productSlug: slug,
      id: 'box',
      name: 'Box',
      price: 1205,
      availability: 'available',
    });

    const body = (postcode: string, expectedFeePence = 350) => ({
      action: 'quote',
      lines: [{ slug, variantId: 'box', quantity: 1, price: 1205 }],
      fulfilment: { methodId: 'local', postcode, expectedFeePence },
    });
    const outOfArea = await post(body('NW1A 1AA', 425));
    expect(outOfArea.status).toBe(409);
    expect(await outOfArea.json()).toMatchObject({
      status: 'fulfilment-invalid',
      code: 'ineligible',
    });

    const feeChanged = await post(body('SW1A 1AA'));
    expect(feeChanged.status).toBe(409);
    const pending = await feeChanged.json();
    quoteIds.push(pending.quote.id);
    expect(pending).toMatchObject({
      status: 'confirmation-required',
      quote: {
        itemsSubtotal: 1205,
        total: 1630,
        fulfilment: { name: 'Local test delivery', feePence: 425 },
      },
    });
    const accepted = await post({
      action: 'confirm',
      quoteId: pending.quote.id,
    });
    expect(accepted.status).toBe(200);
    expect(await accepted.json()).toMatchObject({
      quote: { total: 1630, fulfilment: { feePence: 425 } },
    });

    await db
      .update(fulfilmentMethods)
      .set({ enabled: false })
      .where(eq(fulfilmentMethods.id, 'local'));
    const disabled = await post(body('SW1A 1AA', 425));
    expect(disabled.status).toBe(409);
    expect(await disabled.json()).toMatchObject({
      status: 'fulfilment-invalid',
      code: 'disabled',
    });

    await db
      .update(fulfilmentMethods)
      .set({ enabled: true, minimumSubtotalPence: 1500 })
      .where(eq(fulfilmentMethods.id, 'local'));
    const belowMinimum = await post(body('SW1A 1AA', 425));
    expect(belowMinimum.status).toBe(422);
    expect(await belowMinimum.json()).toMatchObject({
      status: 'fulfilment-invalid',
      code: 'minimum',
    });
  } finally {
    if (original)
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
    await db.delete(basketQuotes).where(inArray(basketQuotes.id, quoteIds));
    await db.delete(variants).where(eq(variants.productSlug, slug));
    await db.delete(products).where(eq(products.slug, slug));
    await db.delete(categories).where(eq(categories.id, categoryId));
    await db.$client.end();
    vi.unstubAllEnvs();
  }
});
