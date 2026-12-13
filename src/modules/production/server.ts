import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import {
  getDatabase,
  type DatabaseTransaction,
} from '../../infrastructure/db/connection.server.ts';
import {
  readAdminMutationSession,
  readAdminSession,
} from '../identity/server.ts';
import {
  productionCapacityAllocations,
  productionCapacityAudit,
  productionDailyCapacity,
} from './schema.ts';
import { productionDateSchema } from './shared.ts';

export { buildDailyProductionWorksheet } from './worksheet.server.ts';
export type { ProductionRow } from './shared.ts';

export const defaultDemonstrationDailyLimit = 24;

export class ProductionCapacityUnavailable extends Error {
  constructor() {
    super('Demonstration production capacity is full.');
  }
}

const capacityInputSchema = z.object({
  businessDate: productionDateSchema,
  dailyLimit: z.number().int().min(1).max(10_000),
});

async function ensureCapacityRow(
  tx: DatabaseTransaction,
  businessDate: string,
) {
  await tx
    .insert(productionDailyCapacity)
    .values({ businessDate })
    .onConflictDoNothing({ target: productionDailyCapacity.businessDate });
  const [capacity] = await tx
    .select()
    .from(productionDailyCapacity)
    .where(eq(productionDailyCapacity.businessDate, businessDate))
    .for('update');
  if (!capacity) throw new Error('Production capacity row was not created.');
  return capacity;
}

export async function readDailyProductionCapacity(
  headers: Headers,
  businessDateInput: unknown,
) {
  if (!(await readAdminSession(headers))) return null;
  const businessDate = productionDateSchema.safeParse(businessDateInput);
  if (!businessDate.success) return undefined;
  const [capacity] = await getDatabase()
    .select()
    .from(productionDailyCapacity)
    .where(eq(productionDailyCapacity.businessDate, businessDate.data));
  return (
    capacity ?? {
      businessDate: businessDate.data,
      dailyLimit: defaultDemonstrationDailyLimit,
      reservedUnits: 0,
      confirmedUnits: 0,
      updatedBy: null,
      updatedAt: null,
    }
  );
}

export async function reserveProductionCapacityInTransaction(
  tx: DatabaseTransaction,
  orderId: string,
  businessDateInput: unknown,
  unitsInput: unknown,
  now = new Date(),
) {
  const input = z
    .object({
      orderId: z.uuid(),
      businessDate: productionDateSchema,
      units: z.number().int().positive().max(10_000),
    })
    .safeParse({ orderId, businessDate: businessDateInput, units: unitsInput });
  if (!input.success) return { ok: false as const, code: 'invalid' as const };

  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${input.data.orderId}, 0))`,
  );

  const existing = await tx
    .select()
    .from(productionCapacityAllocations)
    .where(eq(productionCapacityAllocations.orderId, input.data.orderId))
    .for('update');
  const prior = existing[0];
  if (prior) {
    if (
      prior.businessDate === input.data.businessDate &&
      prior.units === input.data.units &&
      prior.status !== 'released'
    )
      return { ok: true as const, reused: true as const };
    return { ok: false as const, code: 'conflict' as const };
  }

  const capacity = await ensureCapacityRow(tx, input.data.businessDate);
  const allocated = capacity.reservedUnits + capacity.confirmedUnits;
  if (allocated + input.data.units > capacity.dailyLimit)
    return { ok: false as const, code: 'capacity' as const };

  await tx.insert(productionCapacityAllocations).values({
    orderId: input.data.orderId,
    businessDate: input.data.businessDate,
    units: input.data.units,
    status: 'reserved',
    createdAt: now,
    updatedAt: now,
  });
  await tx
    .update(productionDailyCapacity)
    .set({ reservedUnits: capacity.reservedUnits + input.data.units })
    .where(eq(productionDailyCapacity.businessDate, capacity.businessDate));
  return { ok: true as const, reused: false as const };
}

export async function confirmProductionCapacityInTransaction(
  tx: DatabaseTransaction,
  orderId: string,
  now = new Date(),
) {
  const [allocation] = await tx
    .select()
    .from(productionCapacityAllocations)
    .where(eq(productionCapacityAllocations.orderId, orderId))
    .for('update');
  if (!allocation) throw new Error('Order production reservation is missing.');
  if (allocation.status === 'confirmed') return { changed: false as const };
  if (allocation.status !== 'reserved')
    throw new Error('Order production reservation cannot be confirmed.');
  const [capacity] = await tx
    .select()
    .from(productionDailyCapacity)
    .where(eq(productionDailyCapacity.businessDate, allocation.businessDate))
    .for('update');
  if (!capacity || capacity.reservedUnits < allocation.units)
    throw new Error('Production reserved counter is inconsistent.');
  await tx
    .update(productionDailyCapacity)
    .set({
      reservedUnits: capacity.reservedUnits - allocation.units,
      confirmedUnits: capacity.confirmedUnits + allocation.units,
    })
    .where(eq(productionDailyCapacity.businessDate, capacity.businessDate));
  await tx
    .update(productionCapacityAllocations)
    .set({ status: 'confirmed', updatedAt: now })
    .where(eq(productionCapacityAllocations.orderId, orderId));
  return { changed: true as const };
}

export async function releaseProductionCapacityInTransaction(
  tx: DatabaseTransaction,
  orderId: string,
  now = new Date(),
) {
  const [allocation] = await tx
    .select()
    .from(productionCapacityAllocations)
    .where(eq(productionCapacityAllocations.orderId, orderId))
    .for('update');
  if (!allocation) throw new Error('Order production reservation is missing.');
  if (allocation.status === 'released') return { released: false as const };
  const [capacity] = await tx
    .select()
    .from(productionDailyCapacity)
    .where(eq(productionDailyCapacity.businessDate, allocation.businessDate))
    .for('update');
  if (!capacity) throw new Error('Production daily capacity row is missing.');
  const field =
    allocation.status === 'reserved' ? 'reservedUnits' : 'confirmedUnits';
  if (capacity[field] < allocation.units)
    throw new Error('Production capacity counter is inconsistent.');
  await tx
    .update(productionDailyCapacity)
    .set({ [field]: capacity[field] - allocation.units })
    .where(eq(productionDailyCapacity.businessDate, capacity.businessDate));
  await tx
    .update(productionCapacityAllocations)
    .set({ status: 'released', updatedAt: now })
    .where(eq(productionCapacityAllocations.orderId, orderId));
  return { released: true as const };
}

export async function changeDailyProductionCapacity(
  request: Request,
  input: unknown,
) {
  const session = await readAdminMutationSession(request);
  if (!session) return { ok: false as const, code: 'unauthorised' as const };
  const parsed = capacityInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const, code: 'invalid' as const };

  return getDatabase().transaction(async (tx) => {
    const current = await ensureCapacityRow(tx, parsed.data.businessDate);
    const allocated = current.reservedUnits + current.confirmedUnits;
    if (parsed.data.dailyLimit < allocated)
      return {
        ok: false as const,
        code: 'below-allocated' as const,
        allocated,
      };
    await tx
      .update(productionDailyCapacity)
      .set({
        dailyLimit: parsed.data.dailyLimit,
        updatedBy: session.user.id,
        updatedAt: new Date(),
      })
      .where(eq(productionDailyCapacity.businessDate, current.businessDate));
    await tx.insert(productionCapacityAudit).values({
      id: randomUUID(),
      actorId: session.user.id,
      businessDate: current.businessDate,
      previousLimit: current.dailyLimit,
      nextLimit: parsed.data.dailyLimit,
    });
    return {
      ok: true as const,
      businessDate: current.businessDate,
      dailyLimit: parsed.data.dailyLimit,
    };
  });
}
