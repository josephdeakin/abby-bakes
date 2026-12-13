import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { afterAll, expect, test, vi } from 'vitest';
import { commerceOrders } from '../src/modules/orders/schema';
import type { OrderSnapshot } from '../src/modules/orders/shared';
import {
  productionCapacityAudit,
  productionCapacityAllocations,
  productionDailyCapacity,
} from '../src/modules/production/schema';
import {
  changeDailyProductionCapacity,
  confirmProductionCapacityInTransaction,
  releaseProductionCapacityInTransaction,
  reserveProductionCapacityInTransaction,
} from '../src/modules/production/server';
import { provisionAdmin } from '../src/modules/identity/provision.server';
import { identity_users } from '../src/modules/identity/schema';
import { signInAdmin } from '../src/modules/identity/server';
import { connectTestDatabase } from './test-database';

vi.stubEnv('DATABASE_URL', process.env.TEST_DATABASE_URL);
vi.stubEnv('ADMIN_ORIGIN', 'https://production.example.test');
vi.stubEnv('BETTER_AUTH_SECRET', randomBytes(32).toString('hex'));
const db = await connectTestDatabase();
afterAll(async () => db.$client.end());

test('daily capacity reservations are atomic, distinguish confirmation and release on rollback', async () => {
  await migrate(db, { migrationsFolder: './drizzle' });
  const businessDate = '2031-02-10';
  const [firstOrderId, secondOrderId, rollbackOrderId] = [
    randomUUID(),
    randomUUID(),
    randomUUID(),
  ];
  const orderIds = [firstOrderId, secondOrderId, rollbackOrderId];
  const adminEmail = `capacity-${randomUUID()}@example.test`;
  const adminPassword = randomBytes(24).toString('hex');
  const snapshot: OrderSnapshot = {
    customer: {
      name: 'Capacity fixture',
      email: 'capacity@example.test',
      phone: '',
      fulfilment: 'collection',
    },
    lines: [
      {
        slug: 'capacity-fixture',
        variantId: 'box',
        productName: 'Capacity fixture',
        variantName: 'Box',
        quantity: 1,
        unitPricePence: 100,
        lineTotalPence: 100,
      },
    ],
    itemsSubtotalPence: 100,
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
    totalPence: 100,
  };
  try {
    await provisionAdmin(db, adminEmail, adminPassword);
    await db.insert(commerceOrders).values(
      orderIds.map((id) => ({
        id,
        reference: `AB-TEST-${randomBytes(4).toString('hex').toUpperCase()}`,
        quoteId: randomUUID(),
        allocationId: randomUUID(),
        confirmationTokenHash: createHash('sha256')
          .update(randomBytes(32))
          .digest('hex'),
        status: 'pending',
        paymentStatus: 'unpaid',
        snapshot,
      })),
    );

    const reservations = await Promise.all(
      orderIds
        .slice(0, 2)
        .map((orderId) =>
          db.transaction((tx) =>
            reserveProductionCapacityInTransaction(
              tx,
              orderId,
              businessDate,
              16,
            ),
          ),
        ),
    );
    expect(reservations).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ ok: true, reused: false }),
        expect.objectContaining({ ok: false, code: 'capacity' }),
      ]),
    );
    const winningOrderId = reservations[0]?.ok ? firstOrderId : secondOrderId;
    const [reserved] = await db
      .select()
      .from(productionDailyCapacity)
      .where(eq(productionDailyCapacity.businessDate, businessDate));
    expect(reserved).toMatchObject({
      dailyLimit: 24,
      reservedUnits: 16,
      confirmedUnits: 0,
    });

    await expect(
      db.transaction(async (tx) => {
        const result = await reserveProductionCapacityInTransaction(
          tx,
          rollbackOrderId,
          businessDate,
          4,
        );
        expect(result).toMatchObject({ ok: true, reused: false });
        throw new Error('Force transaction rollback.');
      }),
    ).rejects.toThrow('Force transaction rollback.');
    const [afterRollback] = await db
      .select()
      .from(productionDailyCapacity)
      .where(eq(productionDailyCapacity.businessDate, businessDate));
    expect(afterRollback).toMatchObject({
      reservedUnits: 16,
      confirmedUnits: 0,
    });
    expect(
      await db
        .select()
        .from(productionCapacityAllocations)
        .where(eq(productionCapacityAllocations.orderId, rollbackOrderId)),
    ).toHaveLength(0);

    const signIn = await signInAdmin(
      new Request('https://production.example.test/admin/sign-in/', {
        method: 'POST',
        headers: { origin: 'https://production.example.test' },
        body: new URLSearchParams({
          email: adminEmail,
          password: adminPassword,
        }),
      }),
      '127.0.0.1',
    );
    const cookie = signIn.headers
      .getSetCookie()
      .find((value) => value.includes('session_token'))
      ?.split(';')[0];
    if (!cookie)
      throw new Error('Administrator sign-in did not set a session cookie.');
    const capacityRequest = (origin = 'https://production.example.test') =>
      new Request('https://production.example.test/admin/production/change/', {
        method: 'POST',
        headers: { origin, cookie },
      });
    expect(
      await changeDailyProductionCapacity(capacityRequest(), {
        businessDate,
        dailyLimit: 15,
      }),
    ).toMatchObject({
      ok: false,
      code: 'below-allocated',
      allocated: 16,
    });
    expect(
      await changeDailyProductionCapacity(
        capacityRequest('https://attacker.example'),
        { businessDate, dailyLimit: 32 },
      ),
    ).toMatchObject({ ok: false, code: 'unauthorised' });
    expect(
      await changeDailyProductionCapacity(capacityRequest(), {
        businessDate,
        dailyLimit: 32,
      }),
    ).toMatchObject({ ok: true, dailyLimit: 32 });

    await db.transaction((tx) =>
      confirmProductionCapacityInTransaction(tx, winningOrderId),
    );
    const [confirmed] = await db
      .select()
      .from(productionDailyCapacity)
      .where(eq(productionDailyCapacity.businessDate, businessDate));
    expect(confirmed).toMatchObject({ reservedUnits: 0, confirmedUnits: 16 });
    await db.transaction((tx) =>
      releaseProductionCapacityInTransaction(tx, winningOrderId),
    );
    const [released] = await db
      .select()
      .from(productionDailyCapacity)
      .where(eq(productionDailyCapacity.businessDate, businessDate));
    expect(released).toMatchObject({ reservedUnits: 0, confirmedUnits: 0 });
    expect(
      await db.transaction((tx) =>
        releaseProductionCapacityInTransaction(tx, winningOrderId),
      ),
    ).toMatchObject({ released: false });
  } finally {
    await db
      .delete(productionCapacityAudit)
      .where(eq(productionCapacityAudit.businessDate, businessDate));
    await db.delete(identity_users).where(eq(identity_users.email, adminEmail));
    await db
      .delete(productionCapacityAllocations)
      .where(inArray(productionCapacityAllocations.orderId, orderIds));
    await db.delete(commerceOrders).where(inArray(commerceOrders.id, orderIds));
    await db
      .delete(productionDailyCapacity)
      .where(eq(productionDailyCapacity.businessDate, businessDate));
  }
});
