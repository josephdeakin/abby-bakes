import { randomUUID } from 'node:crypto';
import { and, eq, gt, lt, sql } from 'drizzle-orm';
import { z } from 'zod';
import {
  getDatabase,
  type DatabaseTransaction,
} from '../../infrastructure/db/connection.server.ts';
import { readAdminMutationSession } from '../identity/server.ts';
import {
  fulfilmentAllocations,
  fulfilmentAudit,
  fulfilmentBlackouts,
  fulfilmentMethods,
  fulfilmentScheduleSettings,
  fulfilmentSlots,
} from './schema.ts';
import {
  isSlotBookable,
  londonLocalTimeToUtc,
  type SchedulePolicy,
} from './schedule.shared.ts';
import type { FulfilmentId } from './shared.ts';

const reservationKeySchema = z.string().trim().min(16).max(160);
const methodIdSchema = z.enum(['collection', 'local', 'postage']);
const slotInputSchema = z.object({
  methodId: methodIdSchema,
  businessDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  localStart: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  localEnd: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  capacity: z.number().int().positive().max(500),
});

function policyFrom(
  settings: typeof fulfilmentScheduleSettings.$inferSelect,
): SchedulePolicy {
  return {
    minimumNoticeMinutes: settings.minimumNoticeMinutes,
    bookingCutoffMinutes: settings.bookingCutoffMinutes,
    maximumDaysAhead: settings.maximumDaysAhead,
  };
}

export async function createFulfilmentSlot(
  request: Request,
  input: z.input<typeof slotInputSchema>,
) {
  const session = await readAdminMutationSession(request);
  if (!session) return { ok: false as const, code: 'unauthorised' as const };
  const parsed = slotInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const, code: 'invalid' as const };
  let startsAt: Date;
  let endsAt: Date;
  try {
    startsAt = londonLocalTimeToUtc(
      parsed.data.businessDate,
      parsed.data.localStart,
    );
    endsAt = londonLocalTimeToUtc(
      parsed.data.businessDate,
      parsed.data.localEnd,
    );
  } catch (error) {
    return {
      ok: false as const,
      code: 'invalid-time' as const,
      message:
        error instanceof Error ? error.message : 'Review the local times.',
    };
  }
  if (startsAt >= endsAt)
    return { ok: false as const, code: 'invalid-range' as const };

  const id = randomUUID();
  return getDatabase().transaction(async (tx) => {
    const [settings] = await tx
      .select()
      .from(fulfilmentScheduleSettings)
      .where(eq(fulfilmentScheduleSettings.methodId, parsed.data.methodId))
      .for('update');
    if (!settings)
      return { ok: false as const, code: 'not-configured' as const };
    if (parsed.data.capacity > settings.slotCapacity)
      return {
        ok: false as const,
        code: 'capacity-exceeds-default' as const,
      };
    const [overlap] = await tx
      .select({ id: fulfilmentSlots.id })
      .from(fulfilmentSlots)
      .where(
        and(
          eq(fulfilmentSlots.methodId, parsed.data.methodId),
          eq(fulfilmentSlots.businessDate, parsed.data.businessDate),
          lt(fulfilmentSlots.startsAt, endsAt),
          gt(fulfilmentSlots.endsAt, startsAt),
        ),
      )
      .limit(1);
    if (overlap) return { ok: false as const, code: 'overlap' as const };
    const [slot] = await tx
      .insert(fulfilmentSlots)
      .values({
        id,
        methodId: parsed.data.methodId,
        businessDate: parsed.data.businessDate,
        localStart: parsed.data.localStart,
        localEnd: parsed.data.localEnd,
        startsAt,
        endsAt,
        capacity: parsed.data.capacity,
      })
      .returning();
    if (slot)
      await tx.insert(fulfilmentAudit).values({
        actorId: session.user.id,
        methodId: parsed.data.methodId,
        before: null,
        after: slot,
      });
    return { ok: true as const, slot };
  });
}

const scheduleSettingsInput = z.object({
  methodId: methodIdSchema,
  minimumNoticeMinutes: z.number().int().min(0).max(525_600),
  bookingCutoffMinutes: z.number().int().min(0).max(525_600),
  maximumDaysAhead: z.number().int().min(1).max(365),
  slotCapacity: z.number().int().min(1).max(500),
});

export async function changeFulfilmentSchedule(
  request: Request,
  input: z.input<typeof scheduleSettingsInput>,
) {
  const session = await readAdminMutationSession(request);
  if (!session) return { ok: false as const, code: 'unauthorised' as const };
  const parsed = scheduleSettingsInput.safeParse(input);
  if (!parsed.success) return { ok: false as const, code: 'invalid' as const };
  return getDatabase().transaction(async (tx) => {
    const [before] = await tx
      .select()
      .from(fulfilmentScheduleSettings)
      .where(eq(fulfilmentScheduleSettings.methodId, parsed.data.methodId))
      .for('update');
    if (!before) return { ok: false as const, code: 'not-configured' as const };
    const after = {
      minimumNoticeMinutes: parsed.data.minimumNoticeMinutes,
      bookingCutoffMinutes: parsed.data.bookingCutoffMinutes,
      maximumDaysAhead: parsed.data.maximumDaysAhead,
      slotCapacity: parsed.data.slotCapacity,
    };
    if (
      before.minimumNoticeMinutes === after.minimumNoticeMinutes &&
      before.bookingCutoffMinutes === after.bookingCutoffMinutes &&
      before.maximumDaysAhead === after.maximumDaysAhead &&
      before.slotCapacity === after.slotCapacity
    )
      return { ok: true as const, changed: false as const };
    await tx
      .update(fulfilmentScheduleSettings)
      .set(after)
      .where(eq(fulfilmentScheduleSettings.methodId, parsed.data.methodId));
    await tx.insert(fulfilmentAudit).values({
      actorId: session.user.id,
      methodId: parsed.data.methodId,
      before,
      after,
    });
    return { ok: true as const, changed: true as const };
  });
}

const blackoutInput = z.object({
  methodId: methodIdSchema,
  businessDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  blocked: z.boolean(),
  reason: z.string().trim().max(200),
});

export async function changeFulfilmentBlackout(
  request: Request,
  input: z.input<typeof blackoutInput>,
) {
  const session = await readAdminMutationSession(request);
  if (!session) return { ok: false as const, code: 'unauthorised' as const };
  const parsed = blackoutInput.safeParse(input);
  if (!parsed.success) return { ok: false as const, code: 'invalid' as const };
  const date = new Date(`${parsed.data.businessDate}T12:00:00Z`);
  if (
    !Number.isFinite(date.getTime()) ||
    date.toISOString().slice(0, 10) !== parsed.data.businessDate ||
    (parsed.data.blocked && parsed.data.reason.length === 0)
  )
    return { ok: false as const, code: 'invalid' as const };
  return getDatabase().transaction(async (tx) => {
    const [settings] = await tx
      .select()
      .from(fulfilmentScheduleSettings)
      .where(eq(fulfilmentScheduleSettings.methodId, parsed.data.methodId))
      .for('update');
    if (!settings)
      return { ok: false as const, code: 'not-configured' as const };
    const [existing] = await tx
      .select()
      .from(fulfilmentBlackouts)
      .where(
        and(
          eq(fulfilmentBlackouts.methodId, parsed.data.methodId),
          eq(fulfilmentBlackouts.businessDate, parsed.data.businessDate),
        ),
      )
      .for('update');
    if (parsed.data.blocked) {
      const [reserved] = await tx
        .select({ id: fulfilmentSlots.id })
        .from(fulfilmentSlots)
        .where(
          and(
            eq(fulfilmentSlots.methodId, parsed.data.methodId),
            eq(fulfilmentSlots.businessDate, parsed.data.businessDate),
            gt(fulfilmentSlots.reservedCount, 0),
          ),
        )
        .limit(1);
      if (reserved)
        return { ok: false as const, code: 'allocations-exist' as const };
      if (existing?.reason === parsed.data.reason)
        return { ok: true as const, changed: false as const };
      await tx
        .insert(fulfilmentBlackouts)
        .values({
          methodId: parsed.data.methodId,
          businessDate: parsed.data.businessDate,
          reason: parsed.data.reason,
        })
        .onConflictDoUpdate({
          target: [
            fulfilmentBlackouts.methodId,
            fulfilmentBlackouts.businessDate,
          ],
          set: { reason: parsed.data.reason },
        });
      await tx.insert(fulfilmentAudit).values({
        actorId: session.user.id,
        methodId: parsed.data.methodId,
        before: existing ?? null,
        after: {
          businessDate: parsed.data.businessDate,
          reason: parsed.data.reason,
        },
      });
      return { ok: true as const, changed: true as const };
    }
    if (!existing) return { ok: true as const, changed: false as const };
    await tx
      .delete(fulfilmentBlackouts)
      .where(
        and(
          eq(fulfilmentBlackouts.methodId, parsed.data.methodId),
          eq(fulfilmentBlackouts.businessDate, parsed.data.businessDate),
        ),
      );
    await tx.insert(fulfilmentAudit).values({
      actorId: session.user.id,
      methodId: parsed.data.methodId,
      before: existing,
      after: { businessDate: parsed.data.businessDate, blocked: false },
    });
    return { ok: true as const, changed: true as const };
  });
}

export async function listAvailableFulfilmentSlots(
  methodIdInput: string,
  now = new Date(),
) {
  const methodId = methodIdSchema.safeParse(methodIdInput);
  if (!methodId.success) return [];
  const db = getDatabase();
  const [method] = await db
    .select()
    .from(fulfilmentMethods)
    .where(eq(fulfilmentMethods.id, methodId.data));
  if (!method?.enabled) return [];
  const [settings] = await db
    .select()
    .from(fulfilmentScheduleSettings)
    .where(eq(fulfilmentScheduleSettings.methodId, methodId.data));
  if (!settings) return [];
  const slots = await db
    .select()
    .from(fulfilmentSlots)
    .where(eq(fulfilmentSlots.methodId, methodId.data));
  const blackouts = await db
    .select({ businessDate: fulfilmentBlackouts.businessDate })
    .from(fulfilmentBlackouts)
    .where(eq(fulfilmentBlackouts.methodId, methodId.data));
  const blackoutDates = blackouts.map(({ businessDate }) => businessDate);
  const policy = policyFrom(settings);
  return slots
    .filter((slot) =>
      isSlotBookable(
        {
          ...slot,
          businessDate: String(slot.businessDate),
        },
        policy,
        now,
        blackoutDates,
      ),
    )
    .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
}

export type SlotAllocationResult =
  | {
      ok: true;
      allocationId: string;
      slotId: string;
      reused: boolean;
      slot: {
        methodId: FulfilmentId;
        businessDate: string;
        localStart: string;
        localEnd: string;
        startsAt: Date;
        endsAt: Date;
      };
    }
  | {
      ok: false;
      code: 'invalid' | 'unavailable' | 'already-released' | 'key-conflict';
    };

export async function allocateFulfilmentSlotInTransaction(
  tx: DatabaseTransaction,
  slotId: string,
  reservationKey: string,
  now: Date,
  expectedMethodId?: FulfilmentId,
): Promise<SlotAllocationResult> {
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${reservationKey}, 0))`,
  );
  const [existing] = await tx
    .select()
    .from(fulfilmentAllocations)
    .where(eq(fulfilmentAllocations.reservationKey, reservationKey));
  if (existing) {
    if (existing.slotId !== slotId) return { ok: false, code: 'key-conflict' };
    if (existing.status !== 'active')
      return { ok: false, code: 'already-released' };
    const [existingSlot] = await tx
      .select()
      .from(fulfilmentSlots)
      .where(eq(fulfilmentSlots.id, existing.slotId));
    if (
      !existingSlot ||
      (expectedMethodId && existingSlot.methodId !== expectedMethodId)
    )
      return { ok: false, code: 'unavailable' };
    return {
      ok: true,
      allocationId: existing.id,
      slotId: existing.slotId,
      reused: true,
      slot: {
        methodId: existingSlot.methodId as FulfilmentId,
        businessDate: String(existingSlot.businessDate),
        localStart: existingSlot.localStart,
        localEnd: existingSlot.localEnd,
        startsAt: existingSlot.startsAt,
        endsAt: existingSlot.endsAt,
      },
    };
  }

  const [slot] = await tx
    .select()
    .from(fulfilmentSlots)
    .where(eq(fulfilmentSlots.id, slotId))
    .for('update');
  if (!slot) return { ok: false, code: 'unavailable' };
  if (expectedMethodId && slot.methodId !== expectedMethodId)
    return { ok: false, code: 'unavailable' };
  const [method] = await tx
    .select({ enabled: fulfilmentMethods.enabled })
    .from(fulfilmentMethods)
    .where(eq(fulfilmentMethods.id, slot.methodId));
  const [settings] = await tx
    .select()
    .from(fulfilmentScheduleSettings)
    .where(eq(fulfilmentScheduleSettings.methodId, slot.methodId))
    .for('update');
  const blackouts = await tx
    .select({ businessDate: fulfilmentBlackouts.businessDate })
    .from(fulfilmentBlackouts)
    .where(
      and(
        eq(fulfilmentBlackouts.methodId, slot.methodId),
        eq(fulfilmentBlackouts.businessDate, slot.businessDate),
      ),
    );
  if (
    !method?.enabled ||
    !settings ||
    !isSlotBookable(
      { ...slot, businessDate: String(slot.businessDate) },
      policyFrom(settings),
      now,
      blackouts.map(({ businessDate }) => businessDate),
    )
  )
    return { ok: false, code: 'unavailable' };

  const [updated] = await tx
    .update(fulfilmentSlots)
    .set({ reservedCount: sql`${fulfilmentSlots.reservedCount} + 1` })
    .where(
      and(
        eq(fulfilmentSlots.id, slot.id),
        lt(fulfilmentSlots.reservedCount, fulfilmentSlots.capacity),
      ),
    )
    .returning({ id: fulfilmentSlots.id });
  if (!updated) return { ok: false, code: 'unavailable' };

  const allocationId = randomUUID();
  await tx.insert(fulfilmentAllocations).values({
    id: allocationId,
    reservationKey,
    slotId: slot.id,
  });
  return {
    ok: true,
    allocationId,
    slotId: slot.id,
    reused: false,
    slot: {
      methodId: slot.methodId as FulfilmentId,
      businessDate: String(slot.businessDate),
      localStart: slot.localStart,
      localEnd: slot.localEnd,
      startsAt: slot.startsAt,
      endsAt: slot.endsAt,
    },
  };
}

export async function allocateFulfilmentSlot(
  slotId: string,
  reservationKeyInput: string,
  now = new Date(),
  expectedMethodId?: FulfilmentId,
): Promise<SlotAllocationResult> {
  const key = reservationKeySchema.safeParse(reservationKeyInput);
  if (!key.success) return { ok: false, code: 'invalid' };
  const db = getDatabase();
  return db.transaction((tx) =>
    allocateFulfilmentSlotInTransaction(
      tx,
      slotId,
      key.data,
      now,
      expectedMethodId,
    ),
  );
}

export async function releaseFulfilmentSlotInTransaction(
  tx: DatabaseTransaction,
  reservationKeyInput: string,
  now = new Date(),
) {
  const key = reservationKeySchema.safeParse(reservationKeyInput);
  if (!key.success) return { ok: false as const, code: 'invalid' as const };
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${key.data}, 0))`,
  );
  const [allocation] = await tx
    .select()
    .from(fulfilmentAllocations)
    .where(eq(fulfilmentAllocations.reservationKey, key.data))
    .for('update');
  if (!allocation) return { ok: false as const, code: 'missing' as const };
  if (allocation.status === 'released')
    return { ok: true as const, released: false as const };
  const [slot] = await tx
    .select()
    .from(fulfilmentSlots)
    .where(eq(fulfilmentSlots.id, allocation.slotId))
    .for('update');
  if (!slot || slot.reservedCount < 1)
    throw new Error('Fulfilment reservation counter is inconsistent.');
  await tx
    .update(fulfilmentSlots)
    .set({ reservedCount: slot.reservedCount - 1 })
    .where(eq(fulfilmentSlots.id, slot.id));
  await tx
    .update(fulfilmentAllocations)
    .set({ status: 'released', releasedAt: now })
    .where(eq(fulfilmentAllocations.id, allocation.id));
  return { ok: true as const, released: true as const };
}

export async function releaseFulfilmentSlot(reservationKeyInput: string) {
  return getDatabase().transaction((tx) =>
    releaseFulfilmentSlotInTransaction(tx, reservationKeyInput),
  );
}
