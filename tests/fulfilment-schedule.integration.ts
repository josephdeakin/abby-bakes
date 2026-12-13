import { randomUUID } from 'node:crypto';
import { and, eq, inArray } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { afterAll, expect, test, vi } from 'vitest';
import {
  fulfilmentAllocations,
  fulfilmentBlackouts,
  fulfilmentMethods,
  fulfilmentScheduleSettings,
  fulfilmentSlots,
} from '../src/modules/fulfilment/schema';
import {
  allocateFulfilmentSlot,
  listAvailableFulfilmentSlots,
  releaseFulfilmentSlot,
} from '../src/modules/fulfilment/schedule.server';
import { londonLocalTimeToUtc } from '../src/modules/fulfilment/schedule.shared';
import { connectTestDatabase } from './test-database';

vi.stubEnv('DATABASE_URL', process.env.TEST_DATABASE_URL);
const db = await connectTestDatabase();
afterAll(async () => db.$client.end());

test('slot allocation is concurrency safe, idempotent and releasable once', async () => {
  await migrate(db, { migrationsFolder: './drizzle' });
  const methodId = 'collection';
  const [originalMethod] = await db
    .select()
    .from(fulfilmentMethods)
    .where(eq(fulfilmentMethods.id, methodId));
  const [originalSettings] = await db
    .select()
    .from(fulfilmentScheduleSettings)
    .where(eq(fulfilmentScheduleSettings.methodId, methodId));
  const date = new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10);
  const slotIds = [randomUUID(), randomUUID()];
  const reservationKeys = Array.from(
    { length: 12 },
    () => `schedule-${randomUUID()}`,
  );
  const allocatedKeys: string[] = [];
  try {
    await db
      .update(fulfilmentMethods)
      .set({ enabled: true })
      .where(eq(fulfilmentMethods.id, methodId));
    await db
      .update(fulfilmentScheduleSettings)
      .set({
        minimumNoticeMinutes: 0,
        bookingCutoffMinutes: 0,
        maximumDaysAhead: 60,
        slotCapacity: 2,
      })
      .where(eq(fulfilmentScheduleSettings.methodId, methodId));
    await db.insert(fulfilmentSlots).values([
      {
        id: slotIds[0]!,
        methodId,
        businessDate: date,
        localStart: '10:00',
        localEnd: '11:00',
        startsAt: londonLocalTimeToUtc(date, '10:00'),
        endsAt: londonLocalTimeToUtc(date, '11:00'),
        capacity: 1,
      },
      {
        id: slotIds[1]!,
        methodId,
        businessDate: date,
        localStart: '12:00',
        localEnd: '13:00',
        startsAt: londonLocalTimeToUtc(date, '12:00'),
        endsAt: londonLocalTimeToUtc(date, '13:00'),
        capacity: 2,
      },
    ]);
    await db.insert(fulfilmentBlackouts).values({
      methodId,
      businessDate: date,
      reason: 'Integration fixture',
    });
    const blocked = await listAvailableFulfilmentSlots(methodId, new Date());
    expect(blocked.some((slot) => slot.businessDate === date)).toBe(false);
    await db
      .delete(fulfilmentBlackouts)
      .where(
        and(
          eq(fulfilmentBlackouts.methodId, methodId),
          eq(fulfilmentBlackouts.businessDate, date),
        ),
      );
    expect(
      (await listAvailableFulfilmentSlots(methodId, new Date())).some(
        (slot) => slot.businessDate === date,
      ),
    ).toBe(true);

    const results = await Promise.all(
      reservationKeys.map(async (key) => ({
        key,
        result: await allocateFulfilmentSlot(slotIds[0]!, key, new Date()),
      })),
    );
    const winners = results.filter((item) => item.result.ok);
    expect(winners).toHaveLength(1);
    const winner = winners[0]!;
    allocatedKeys.push(winner.key);
    expect(winner.result).toMatchObject({ ok: true, reused: false });
    const [fullSlot] = await db
      .select()
      .from(fulfilmentSlots)
      .where(eq(fulfilmentSlots.id, slotIds[0]!));
    expect(fullSlot?.reservedCount).toBe(1);

    expect(
      await allocateFulfilmentSlot(slotIds[0]!, winner.key, new Date()),
    ).toMatchObject({ ok: true, reused: true });
    expect(
      await allocateFulfilmentSlot(slotIds[1]!, winner.key, new Date()),
    ).toEqual({ ok: false, code: 'key-conflict' });
    expect(await releaseFulfilmentSlot(winner.key)).toEqual({
      ok: true,
      released: true,
    });
    expect(await releaseFulfilmentSlot(winner.key)).toEqual({
      ok: true,
      released: false,
    });
    expect(
      await allocateFulfilmentSlot(slotIds[0]!, winner.key, new Date()),
    ).toEqual({ ok: false, code: 'already-released' });
    const [releasedSlot] = await db
      .select()
      .from(fulfilmentSlots)
      .where(eq(fulfilmentSlots.id, slotIds[0]!));
    expect(releasedSlot?.reservedCount).toBe(0);
  } finally {
    await db
      .delete(fulfilmentAllocations)
      .where(inArray(fulfilmentAllocations.slotId, slotIds));
    await db
      .delete(fulfilmentSlots)
      .where(inArray(fulfilmentSlots.id, slotIds));
    await db
      .delete(fulfilmentBlackouts)
      .where(eq(fulfilmentBlackouts.methodId, methodId));
    if (originalSettings)
      await db
        .update(fulfilmentScheduleSettings)
        .set(originalSettings)
        .where(eq(fulfilmentScheduleSettings.methodId, methodId));
    if (originalMethod)
      await db
        .update(fulfilmentMethods)
        .set({ enabled: originalMethod.enabled })
        .where(eq(fulfilmentMethods.id, methodId));
  }
});
