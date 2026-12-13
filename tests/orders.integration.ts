import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { afterAll, expect, test, vi } from 'vitest';
import { basketQuotes, type QuoteLine } from '../src/modules/basket/schema';
import {
  categories,
  products,
  variants,
} from '../src/modules/catalogue/schema';
import { commerceOrders } from '../src/modules/orders/schema';
import { businessSettings } from '../src/modules/settings/schema';
import { stripePaymentAttempts } from '../src/modules/payments/schema';
import { createStripeCheckoutSession } from '../src/modules/payments/server';
import {
  productionCapacityAllocations,
  productionDailyCapacity,
} from '../src/modules/production/schema';
import { releaseProductionCapacityInTransaction } from '../src/modules/production/server';
import {
  createPersistentOrder,
  newConfirmationToken,
  readOrderConfirmation,
} from '../src/modules/orders/server';
import {
  fulfilmentAllocations,
  fulfilmentSlots,
} from '../src/modules/fulfilment/schema';
import {
  listAvailableFulfilmentSlots,
  releaseFulfilmentSlot,
} from '../src/modules/fulfilment/schedule.server';
import { connectTestDatabase } from './test-database';

vi.stubEnv('DATABASE_URL', process.env.TEST_DATABASE_URL);
const db = await connectTestDatabase();
afterAll(async () => db.$client.end());

test('checkout revalidates a quote and atomically saves an idempotent, private unpaid order', async () => {
  await migrate(db, { migrationsFolder: './drizzle' });
  const slug = `persistent-order-${randomUUID()}`;
  const variantId = 'box';
  const productName = 'Persistent order fixture';
  const now = new Date();
  const lines: QuoteLine[] = [
    {
      slug,
      variantId,
      productName,
      variantName: 'Box of 4',
      quantity: 1,
      unitPrice: 1500,
    },
  ];
  const quoteIds: string[] = [];
  const priceChangedQuoteId = randomUUID();
  quoteIds.push(priceChangedQuoteId);
  const successQuoteId = randomUUID();
  quoteIds.push(successQuoteId);
  const rollbackQuoteId = randomUUID();
  quoteIds.push(rollbackQuoteId);
  const capacityQuoteId = randomUUID();
  quoteIds.push(capacityQuoteId);

  function quote(id: string) {
    return {
      id,
      status: 'confirmed',
      lines,
      fulfilment: {
        methodId: 'collection' as const,
        name: 'Local collection',
        feePence: 0,
      },
      itemsSubtotal: 1500,
      total: 1500,
      createdAt: now,
      expiresAt: new Date(now.getTime() + 15 * 60_000),
      confirmedAt: now,
    };
  }

  const [availableSlot] = await listAvailableFulfilmentSlots('collection', now);
  if (!availableSlot) throw new Error('Migration did not seed preview slots.');
  const [previousSettings] = await db.select().from(businessSettings);

  try {
    vi.stubEnv(
      'STRIPE_SECRET_KEY',
      `sk_test_${randomUUID().replaceAll('-', '')}`,
    );
    vi.stubEnv('SITE_URL', 'https://abby.example.test');
    await db
      .insert(categories)
      .values({
        id: 'cookies',
        name: 'Cookies',
      })
      .onConflictDoNothing();
    await db.insert(products).values({
      slug,
      name: productName,
      categoryId: 'cookies',
      description: 'Integration fixture',
      published: true,
      images: [
        { src: '/fixture.webp', alt: 'Fixture', width: 800, height: 800 },
      ],
    });
    await db.insert(variants).values({
      productSlug: slug,
      id: variantId,
      name: 'Box of 4',
      price: 1500,
      availability: 'available',
    });
    await db
      .insert(basketQuotes)
      .values([
        quote(priceChangedQuoteId),
        quote(successQuoteId),
        quote(rollbackQuoteId),
        quote(capacityQuoteId),
      ]);

    const token = newConfirmationToken();
    const baseInput = {
      slotId: availableSlot.id,
      idempotencyKey: randomUUID(),
      confirmationToken: token,
      customer: {
        name: 'Sample Buyer',
        email: 'sample@example.com',
        phone: '',
        fulfilment: 'collection',
      },
    };
    await db
      .insert(businessSettings)
      .values({ id: 'storefront', storefrontAvailable: false })
      .onConflictDoUpdate({
        target: businessSettings.id,
        set: { storefrontAvailable: false },
      });
    const paused = await createPersistentOrder(
      { ...baseInput, quoteId: successQuoteId },
      now,
    );
    expect(paused).toMatchObject({
      ok: false,
      status: 409,
      message: 'Checkout is temporarily unavailable.',
    });
    await db.update(businessSettings).set({ storefrontAvailable: true });
    await db
      .update(variants)
      .set({ price: 1600 })
      .where(eq(variants.productSlug, slug));
    const changed = await createPersistentOrder(
      { ...baseInput, quoteId: priceChangedQuoteId },
      now,
    );
    expect(changed).toMatchObject({ ok: false, code: 'quote-changed' });
    await db
      .update(variants)
      .set({ price: 1500 })
      .where(eq(variants.productSlug, slug));
    const successInput = {
      ...baseInput,
      quoteId: successQuoteId,
      idempotencyKey: randomUUID(),
    };
    const retries = await Promise.all([
      createPersistentOrder(successInput, now),
      createPersistentOrder(successInput, now),
    ]);
    expect(retries.every(({ ok }) => ok)).toBe(true);
    const created = retries.find((result) => result.ok);
    if (!created?.ok) throw new Error('Persistent order was not created.');
    expect(retries.map((result) => result.ok && result.reference)).toEqual([
      created.reference,
      created.reference,
    ]);
    expect(retries.filter((result) => result.ok && result.reused)).toHaveLength(
      1,
    );
    let stripeCalls = 0;
    const session = await createStripeCheckoutSession(
      { confirmationToken: created.confirmationToken },
      async (url, init) => {
        stripeCalls += 1;
        expect(url).toBe('https://api.stripe.com/v1/checkout/sessions');
        expect(new Headers(init?.headers).get('authorization')).toMatch(
          /^Bearer sk_test_/,
        );
        const body = new URLSearchParams(String(init?.body));
        expect(body.get('mode')).toBe('payment');
        expect(body.get('line_items[0][price_data][currency]')).toBe('gbp');
        expect(body.get('line_items[0][price_data][unit_amount]')).toBe('1500');
        expect(body.get('line_items[0][quantity]')).toBe('1');
        expect(body.get('customer_email')).toBe('sample@example.com');
        expect(
          body.get('payment_intent_data[metadata][order_id]'),
        ).toBeTruthy();
        expect(body.get('success_url')).toContain('{CHECKOUT_SESSION_ID}');
        expect(new Headers(init?.headers).get('idempotency-key')).toMatch(
          /^abby-checkout-/,
        );
        return Response.json({
          id: 'cs_test_fixture001',
          url: 'https://checkout.stripe.com/c/pay/cs_test_fixture001',
          expires_at: Math.floor((now.getTime() + 60 * 60_000) / 1000),
          amount_total: 1500,
          currency: 'gbp',
          livemode: false,
          payment_status: 'unpaid',
          status: 'open',
        });
      },
      now,
    );
    expect(session).toMatchObject({ ok: true, reused: false });
    if (!session.ok) throw new Error('Stripe session fixture failed.');
    expect(session.sessionId).toBe('cs_test_fixture001');
    expect(
      await createStripeCheckoutSession(
        { confirmationToken: created.confirmationToken },
        async () => {
          stripeCalls += 1;
          throw new Error('Open sessions must be reused.');
        },
        now,
      ),
    ).toEqual({
      ok: true,
      url: session.url,
      sessionId: 'cs_test_fixture001',
      reused: true,
    });
    expect(stripeCalls).toBe(1);
    expect(
      await db
        .select({ paymentStatus: commerceOrders.paymentStatus })
        .from(commerceOrders)
        .where(eq(commerceOrders.quoteId, successQuoteId)),
    ).toEqual([{ paymentStatus: 'unpaid' }]);
    expect(created.reference).toMatch(/^AB-TEST-[A-F0-9]{8}$/);

    const confirmation = await readOrderConfirmation(token);
    expect(confirmation).toMatchObject({
      reference: created.reference,
      status: 'pending',
      paymentStatus: 'unpaid',
      snapshot: {
        customer: { email: 'sample@example.com' },
        itemsSubtotalPence: 1500,
        totalPence: 1500,
        fulfilment: {
          methodId: 'collection',
          businessDate: availableSlot.businessDate,
        },
      },
    });
    expect(await readOrderConfirmation('A'.repeat(43))).toBeUndefined();
    const [saved] = await db
      .select()
      .from(commerceOrders)
      .where(eq(commerceOrders.reference, created.reference));
    expect(saved?.confirmationTokenHash).not.toBe(token);
    expect(saved?.snapshot).toMatchObject({ totalPence: 1500 });

    const mismatch = await createPersistentOrder(
      {
        ...successInput,
        customer: { ...successInput.customer, name: 'Different Buyer' },
      },
      now,
    );
    expect(mismatch).toMatchObject({
      ok: false,
      code: 'idempotency-conflict',
    });

    const rollbackInput = {
      ...baseInput,
      quoteId: rollbackQuoteId,
      idempotencyKey: randomUUID(),
    };
    const [beforeRollback] = await db
      .select()
      .from(fulfilmentSlots)
      .where(eq(fulfilmentSlots.id, availableSlot.id));
    await expect(createPersistentOrder(rollbackInput, now)).rejects.toThrow();
    const [afterRollback] = await db
      .select()
      .from(fulfilmentSlots)
      .where(eq(fulfilmentSlots.id, availableSlot.id));
    expect(afterRollback?.reservedCount).toBe(beforeRollback?.reservedCount);

    await db
      .update(productionDailyCapacity)
      .set({ dailyLimit: 1 })
      .where(
        eq(productionDailyCapacity.businessDate, availableSlot.businessDate),
      );
    const [beforeCapacityFailure] = await db
      .select({ reservedCount: fulfilmentSlots.reservedCount })
      .from(fulfilmentSlots)
      .where(eq(fulfilmentSlots.id, availableSlot.id));
    const capacityDenied = await createPersistentOrder(
      {
        ...baseInput,
        quoteId: capacityQuoteId,
        idempotencyKey: randomUUID(),
        confirmationToken: newConfirmationToken(),
      },
      now,
    );
    expect(capacityDenied).toMatchObject({
      ok: false,
      status: 409,
      code: 'production-capacity-unavailable',
    });
    const [afterCapacityFailure] = await db
      .select({ reservedCount: fulfilmentSlots.reservedCount })
      .from(fulfilmentSlots)
      .where(eq(fulfilmentSlots.id, availableSlot.id));
    expect(afterCapacityFailure).toEqual(beforeCapacityFailure);
    expect(
      await db
        .select()
        .from(commerceOrders)
        .where(eq(commerceOrders.quoteId, capacityQuoteId)),
    ).toHaveLength(0);
  } finally {
    if (previousSettings)
      await db.update(businessSettings).set(previousSettings);
    else await db.delete(businessSettings);
    const [orders] = await db
      .select({
        id: commerceOrders.id,
        allocationId: commerceOrders.allocationId,
      })
      .from(commerceOrders)
      .where(eq(commerceOrders.quoteId, successQuoteId));
    if (orders) {
      await db
        .delete(stripePaymentAttempts)
        .where(eq(stripePaymentAttempts.orderId, orders.id));
      await db.transaction((tx) =>
        releaseProductionCapacityInTransaction(tx, orders.id),
      );
      await releaseFulfilmentSlot(orders.id);
      await db
        .delete(productionCapacityAllocations)
        .where(eq(productionCapacityAllocations.orderId, orders.id));
      await db.delete(commerceOrders).where(eq(commerceOrders.id, orders.id));
      await db
        .delete(fulfilmentAllocations)
        .where(eq(fulfilmentAllocations.id, orders.allocationId));
    }
    await db
      .update(productionDailyCapacity)
      .set({ dailyLimit: 24 })
      .where(
        eq(productionDailyCapacity.businessDate, availableSlot.businessDate),
      );
    await db
      .delete(basketQuotes)
      .where(eq(basketQuotes.id, priceChangedQuoteId));
    await db.delete(basketQuotes).where(eq(basketQuotes.id, successQuoteId));
    await db.delete(basketQuotes).where(eq(basketQuotes.id, rollbackQuoteId));
    await db.delete(basketQuotes).where(eq(basketQuotes.id, capacityQuoteId));
    await db.delete(variants).where(eq(variants.productSlug, slug));
    await db.delete(products).where(eq(products.slug, slug));
  }
});
