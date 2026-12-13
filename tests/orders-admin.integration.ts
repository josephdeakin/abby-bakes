import { randomBytes, randomUUID, createHash } from 'node:crypto';
import { desc, eq, inArray } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { afterAll, expect, test, vi } from 'vitest';
import {
  commerceOrderEvents,
  commerceOrders,
} from '../src/modules/orders/schema';
import {
  changeAdminOrder,
  listAcceptedProductionLines,
  listAdminOrders,
  readAdminOrder,
} from '../src/modules/orders/server';
import {
  fulfilmentAllocations,
  fulfilmentSlots,
} from '../src/modules/fulfilment/schema';
import {
  allocateFulfilmentSlot,
  listAvailableFulfilmentSlots,
  releaseFulfilmentSlot,
} from '../src/modules/fulfilment/schedule.server';
import { identity_users } from '../src/modules/identity/schema';
import { provisionAdmin } from '../src/modules/identity/provision.server';
import { signInAdmin } from '../src/modules/identity/server';
import type { OrderSnapshot } from '../src/modules/orders/shared';
import { connectTestDatabase } from './test-database';
import { buildDailyProductionWorksheet } from '../src/modules/production/server';
import {
  productionCapacityAllocations,
  productionDailyCapacity,
} from '../src/modules/production/schema';
import {
  confirmProductionCapacityInTransaction,
  releaseProductionCapacityInTransaction,
  reserveProductionCapacityInTransaction,
} from '../src/modules/production/server';

vi.stubEnv('DATABASE_URL', process.env.TEST_DATABASE_URL);
vi.stubEnv('ADMIN_ORIGIN', 'https://orders.example.test');
vi.stubEnv('BETTER_AUTH_SECRET', randomBytes(32).toString('hex'));
const db = await connectTestDatabase();
afterAll(async () => db.$client.end());

test('administrators filter orders, preserve snapshots and audit idempotent cancellation', async () => {
  await migrate(db, { migrationsFolder: './drizzle' });
  const now = new Date();
  const placedAt = new Date('2026-07-12T23:30:00.000Z');
  const adminEmail = `order-admin-${randomUUID()}@example.test`;
  const password = randomBytes(24).toString('hex');
  const orderId = randomUUID();
  const completedOrderId = randomUUID();
  const tokenHash = createHash('sha256').update(randomBytes(32)).digest('hex');
  const snapshot: OrderSnapshot = {
    customer: {
      name: 'Order Fixture Buyer',
      email: 'order-fixture@example.test',
      phone: '',
      fulfilment: 'collection',
    },
    lines: [
      {
        slug: 'sample-brownies',
        variantId: 'box',
        productName: 'Sample Brownies',
        variantName: 'Box of 4',
        quantity: 1,
        unitPricePence: 1200,
        lineTotalPence: 1200,
      },
    ],
    itemsSubtotalPence: 1200,
    fulfilment: {
      methodId: 'collection',
      name: 'Local collection',
      feePence: 0,
      businessDate: '2027-01-15',
      localStart: '10:00',
      localEnd: '12:00',
      startsAt: '2027-01-15T10:00:00.000Z',
      endsAt: '2027-01-15T12:00:00.000Z',
    },
    totalPence: 1200,
  };
  let allocationId: string | undefined;
  let completedAllocationId: string | undefined;
  let cookie: string | undefined;
  try {
    await provisionAdmin(db, adminEmail, password);
    const response = await signInAdmin(
      new Request('https://orders.example.test/admin/sign-in/', {
        method: 'POST',
        headers: { origin: 'https://orders.example.test' },
        body: new URLSearchParams({ email: adminEmail, password }),
      }),
      '127.0.0.1',
    );
    cookie = response.headers
      .getSetCookie()
      .find((value) => value.includes('session_token'))
      ?.split(';')[0];
    if (!cookie)
      throw new Error('Administrator sign-in did not set a session cookie.');
    const sessionCookie = cookie;
    const headers = new Headers({ cookie: sessionCookie });
    const unauthenticated = await listAdminOrders(new Headers());
    expect(unauthenticated).toBeNull();

    const [availableSlot] = await listAvailableFulfilmentSlots(
      'collection',
      now,
    );
    if (!availableSlot)
      throw new Error('No sample collection slot is available.');
    const [slot] = await db
      .select()
      .from(fulfilmentSlots)
      .where(eq(fulfilmentSlots.id, availableSlot.id));
    if (!slot) throw new Error('The selected sample slot is missing.');
    const allocation = await allocateFulfilmentSlot(
      slot.id,
      orderId,
      now,
      'collection',
    );
    if (!allocation.ok) throw new Error('Could not reserve fixture slot.');
    allocationId = allocation.allocationId;
    await db.insert(commerceOrders).values({
      id: orderId,
      reference: `AB-TEST-${randomBytes(4).toString('hex').toUpperCase()}`,
      quoteId: randomUUID(),
      allocationId,
      confirmationTokenHash: tokenHash,
      status: 'pending',
      paymentStatus: 'unpaid',
      snapshot,
      createdAt: placedAt,
    });
    const productionReservation = await db.transaction((tx) =>
      reserveProductionCapacityInTransaction(tx, orderId, '2027-01-15', 1, now),
    );
    if (!productionReservation.ok)
      throw new Error('Could not reserve fixture production capacity.');

    const filtered = await listAdminOrders(headers, {
      status: 'pending',
      query: 'Order Fixture Buyer',
      from: '2026-07-13',
      to: '2026-07-13',
    });
    expect(filtered?.orders.map(({ id }) => id)).toContain(orderId);
    expect((await readAdminOrder(headers, orderId))?.snapshot).toEqual(
      snapshot,
    );

    const request = (targetOrderId = orderId) =>
      new Request(
        `https://orders.example.test/admin/orders/${targetOrderId}/change/`,
        {
          method: 'POST',
          headers: {
            origin: 'https://orders.example.test',
            cookie: sessionCookie,
          },
        },
      );
    expect(
      await changeAdminOrder(
        new Request(
          `https://orders.example.test/admin/orders/${orderId}/change/`,
          { method: 'POST' },
        ),
        orderId,
        { action: 'note', note: 'Unauthorised note.' },
      ),
    ).toMatchObject({ ok: false, code: 'unauthorised' });
    expect(
      await changeAdminOrder(
        new Request(
          `https://orders.example.test/admin/orders/${orderId}/change/`,
          {
            method: 'POST',
            headers: {
              origin: 'https://attacker.example.test',
              cookie: sessionCookie,
            },
          },
        ),
        orderId,
        { action: 'note', note: 'Cross-origin note.' },
      ),
    ).toMatchObject({ ok: false, code: 'unauthorised' });
    expect(
      await changeAdminOrder(request(), orderId, {
        action: 'transition',
        status: 'completed',
      }),
    ).toMatchObject({ ok: false, code: 'invalid-transition' });
    expect(
      await changeAdminOrder(
        request(),
        orderId,
        { action: 'note', note: 'Call before collection.' },
        now,
      ),
    ).toMatchObject({ ok: true, status: 'pending' });
    expect(
      await changeAdminOrder(
        request(),
        orderId,
        { action: 'transition', status: 'accepted' },
        new Date(now.getTime() + 1000),
      ),
    ).toMatchObject({ ok: true, status: 'accepted', changed: true });
    expect(
      await changeAdminOrder(
        request(),
        orderId,
        { action: 'transition', status: 'ready' },
        new Date(now.getTime() + 2000),
      ),
    ).toMatchObject({ ok: true, status: 'ready', changed: true });
    const cancellationRetries = await Promise.all([
      changeAdminOrder(
        request(),
        orderId,
        { action: 'transition', status: 'cancelled' },
        new Date(now.getTime() + 3000),
      ),
      changeAdminOrder(
        request(),
        orderId,
        { action: 'transition', status: 'cancelled' },
        new Date(now.getTime() + 4000),
      ),
    ]);
    expect(cancellationRetries).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          ok: true,
          status: 'cancelled',
          changed: true,
        }),
        expect.objectContaining({
          ok: true,
          status: 'cancelled',
          changed: false,
        }),
      ]),
    );

    const [saved] = await db
      .select()
      .from(commerceOrders)
      .where(eq(commerceOrders.id, orderId));
    const [savedSlot] = await db
      .select()
      .from(fulfilmentSlots)
      .where(eq(fulfilmentSlots.id, slot.id));
    const [allocationRow] = await db
      .select()
      .from(fulfilmentAllocations)
      .where(eq(fulfilmentAllocations.id, allocationId));
    const history = await db
      .select()
      .from(commerceOrderEvents)
      .where(eq(commerceOrderEvents.orderId, orderId))
      .orderBy(desc(commerceOrderEvents.occurredAt));
    expect(saved?.status).toBe('cancelled');
    expect(saved?.paymentStatus).toBe('unpaid');
    expect(saved?.snapshot).toEqual(snapshot);
    expect(savedSlot?.reservedCount).toBe(slot.reservedCount);
    expect(allocationRow?.status).toBe('released');
    const [dailyCapacityAfterCancel] = await db
      .select()
      .from(productionDailyCapacity)
      .where(eq(productionDailyCapacity.businessDate, '2027-01-15'));
    expect(dailyCapacityAfterCancel).toMatchObject({
      reservedUnits: 0,
      confirmedUnits: 0,
    });
    expect(
      history.map(({ kind, fromStatus, toStatus, note }) => ({
        kind,
        fromStatus,
        toStatus,
        note,
      })),
    ).toEqual([
      {
        kind: 'status',
        fromStatus: 'ready',
        toStatus: 'cancelled',
        note: null,
      },
      {
        kind: 'status',
        fromStatus: 'accepted',
        toStatus: 'ready',
        note: null,
      },
      {
        kind: 'status',
        fromStatus: 'pending',
        toStatus: 'accepted',
        note: null,
      },
      {
        kind: 'note',
        fromStatus: null,
        toStatus: null,
        note: 'Call before collection.',
      },
    ]);

    const completedAllocation = await allocateFulfilmentSlot(
      slot.id,
      completedOrderId,
      now,
      'collection',
    );
    if (!completedAllocation.ok)
      throw new Error('Could not reserve the completion fixture slot.');
    completedAllocationId = completedAllocation.allocationId;
    await db.insert(commerceOrders).values({
      id: completedOrderId,
      reference: `AB-TEST-${randomBytes(4).toString('hex').toUpperCase()}`,
      quoteId: randomUUID(),
      allocationId: completedAllocationId,
      confirmationTokenHash: createHash('sha256')
        .update(randomBytes(32))
        .digest('hex'),
      status: 'pending',
      paymentStatus: 'unpaid',
      snapshot,
      createdAt: placedAt,
    });
    const completedProductionReservation = await db.transaction((tx) =>
      reserveProductionCapacityInTransaction(
        tx,
        completedOrderId,
        '2027-01-15',
        1,
        now,
      ),
    );
    if (!completedProductionReservation.ok)
      throw new Error('Could not reserve completion production capacity.');
    expect(
      await changeAdminOrder(
        request(completedOrderId),
        completedOrderId,
        { action: 'transition', status: 'accepted' },
        now,
      ),
    ).toMatchObject({ ok: true, status: 'accepted' });
    const confirmedCapacity = await db.transaction((tx) =>
      confirmProductionCapacityInTransaction(tx, completedOrderId),
    );
    expect(confirmedCapacity.changed).toBe(false);
    expect(
      await changeAdminOrder(
        request(completedOrderId),
        completedOrderId,
        { action: 'transition', status: 'ready' },
        new Date(now.getTime() + 1000),
      ),
    ).toMatchObject({ ok: true, status: 'ready' });
    expect(
      await changeAdminOrder(
        request(completedOrderId),
        completedOrderId,
        { action: 'transition', status: 'completed' },
        new Date(now.getTime() + 2000),
      ),
    ).toMatchObject({ ok: true, status: 'completed' });
    expect(
      await changeAdminOrder(request(completedOrderId), completedOrderId, {
        action: 'transition',
        status: 'cancelled',
      }),
    ).toMatchObject({ ok: false, code: 'invalid-transition' });
    const [completed] = await db
      .select()
      .from(commerceOrders)
      .where(eq(commerceOrders.id, completedOrderId));
    expect(completed).toMatchObject({
      status: 'completed',
      paymentStatus: 'unpaid',
      snapshot,
    });
    const [dailyCapacityAfterAcceptance] = await db
      .select()
      .from(productionDailyCapacity)
      .where(eq(productionDailyCapacity.businessDate, '2027-01-15'));
    expect(dailyCapacityAfterAcceptance).toMatchObject({
      reservedUnits: 0,
      confirmedUnits: 1,
    });
  } finally {
    if (allocationId) {
      await db.transaction((tx) =>
        releaseProductionCapacityInTransaction(tx, orderId),
      );
      await releaseFulfilmentSlot(orderId);
      await db.delete(commerceOrders).where(eq(commerceOrders.id, orderId));
      await db
        .delete(fulfilmentAllocations)
        .where(eq(fulfilmentAllocations.id, allocationId));
    }
    if (completedAllocationId) {
      await db.transaction((tx) =>
        releaseProductionCapacityInTransaction(tx, completedOrderId),
      );
      await releaseFulfilmentSlot(completedOrderId);
      await db
        .delete(commerceOrders)
        .where(eq(commerceOrders.id, completedOrderId));
      await db
        .delete(fulfilmentAllocations)
        .where(eq(fulfilmentAllocations.id, completedAllocationId));
    }
    await db
      .delete(productionCapacityAllocations)
      .where(
        inArray(productionCapacityAllocations.orderId, [
          orderId,
          completedOrderId,
        ]),
      );
    await db.delete(identity_users).where(eq(identity_users.email, adminEmail));
  }
});

test('production worksheet totals accepted ordered units and excludes other statuses and dates', async () => {
  const adminEmail = `production-admin-${randomUUID()}@example.test`;
  const password = randomBytes(24).toString('hex');
  const ids = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
  const date = '2027-01-15';
  const snapshot = (quantity: number, businessDate = date): OrderSnapshot => ({
    customer: {
      name: 'Production Fixture Buyer',
      email: 'production@example.test',
      phone: '',
      fulfilment: 'collection',
    },
    lines: [
      {
        slug: 'sample-brownies',
        variantId: 'box',
        productName: 'Sample Brownies',
        variantName: 'Box of 4',
        quantity,
        unitPricePence: 1200,
        lineTotalPence: quantity * 1200,
      },
    ],
    itemsSubtotalPence: quantity * 1200,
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
    totalPence: quantity * 1200,
  });
  let cookie: string | undefined;
  try {
    await provisionAdmin(db, adminEmail, password);
    const response = await signInAdmin(
      new Request('https://orders.example.test/admin/sign-in/', {
        method: 'POST',
        headers: { origin: 'https://orders.example.test' },
        body: new URLSearchParams({ email: adminEmail, password }),
      }),
      '127.0.0.1',
    );
    cookie = response.headers
      .getSetCookie()
      .find((value) => value.includes('session_token'))
      ?.split(';')[0];
    if (!cookie)
      throw new Error('Administrator sign-in did not set a session cookie.');

    for (const [index, id] of ids.entries()) {
      await db.insert(commerceOrders).values({
        id,
        reference: `AB-TEST-${randomBytes(4).toString('hex').toUpperCase()}`,
        quoteId: randomUUID(),
        allocationId: randomUUID(),
        confirmationTokenHash: createHash('sha256')
          .update(randomBytes(32))
          .digest('hex'),
        status: index === 2 ? 'cancelled' : 'accepted',
        paymentStatus: 'unpaid',
        snapshot: snapshot(
          index === 0 ? 2 : 3,
          index === 3 ? '2027-01-16' : date,
        ),
      });
    }

    const headers = new Headers({ cookie });
    expect(await listAcceptedProductionLines(new Headers(), date)).toBeNull();
    const lines = await listAcceptedProductionLines(headers, date);
    const worksheet = buildDailyProductionWorksheet(date, lines);
    expect(worksheet).toMatchObject({
      ok: true,
      businessDate: date,
      totalUnits: 5,
      rows: [
        {
          slug: 'sample-brownies',
          variantId: 'box',
          unit: 'ordered unit',
          quantity: 5,
          orderCount: 2,
        },
      ],
    });
    expect(buildDailyProductionWorksheet('2027-02-30', [])).toMatchObject({
      ok: false,
      code: 'invalid-date',
    });
  } finally {
    await db.delete(commerceOrders).where(inArray(commerceOrders.id, ids));
    await db.delete(identity_users).where(eq(identity_users.email, adminEmail));
  }
});
