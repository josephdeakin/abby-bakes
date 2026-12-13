import { randomUUID } from 'node:crypto';
import { and, desc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { getDatabase } from '../../infrastructure/db/connection.server.ts';
import { releaseFulfilmentSlotInTransaction } from '../fulfilment/server.ts';
import {
  confirmProductionCapacityInTransaction,
  releaseProductionCapacityInTransaction,
} from '../production/server.ts';
import {
  readAdminMutationSession,
  readAdminSession,
} from '../identity/server.ts';
import { commerceOrderEvents, commerceOrders } from './schema.ts';
import {
  orderSnapshotSchema,
  orderStatuses,
  orderStatusSchema,
  type OrderStatus,
} from './shared.ts';

export { orderStatuses };

const dateFilterSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    const date = new Date(`${value}T00:00:00.000Z`);
    return (
      Number.isFinite(date.getTime()) &&
      date.toISOString().slice(0, 10) === value
    );
  });

const listInputSchema = z.object({
  status: orderStatusSchema.optional(),
  query: z.string().trim().max(100).optional(),
  from: dateFilterSchema.optional(),
  to: dateFilterSchema.optional(),
});

export async function listAdminOrders(headers: Headers, input: unknown = {}) {
  if (!(await readAdminSession(headers))) return null;
  const parsed = listInputSchema.safeParse(input);
  if (!parsed.success) return { orders: [], invalidFilter: true };
  const filters = [];
  if (parsed.data.status)
    filters.push(eq(commerceOrders.status, parsed.data.status));
  if (parsed.data.query) {
    const pattern = `%${parsed.data.query.replace(/[\\%_]/g, '\\$&')}%`;
    filters.push(
      sql`(${commerceOrders.reference} ilike ${pattern} escape '\\' or ${commerceOrders.snapshot}->'customer'->>'name' ilike ${pattern} escape '\\' or ${commerceOrders.snapshot}->'customer'->>'email' ilike ${pattern} escape '\\')`,
    );
  }
  if (parsed.data.from)
    filters.push(
      sql`${commerceOrders.createdAt} >= (${parsed.data.from}::date::timestamp at time zone 'Europe/London')`,
    );
  if (parsed.data.to)
    filters.push(
      sql`${commerceOrders.createdAt} < ((${parsed.data.to}::date + 1)::timestamp at time zone 'Europe/London')`,
    );
  const rows = await getDatabase()
    .select()
    .from(commerceOrders)
    .where(filters.length ? and(...filters) : undefined)
    .orderBy(desc(commerceOrders.createdAt))
    .limit(100);
  return {
    orders: rows.flatMap((order) => {
      const snapshot = orderSnapshotSchema.safeParse(order.snapshot);
      const status = orderStatusSchema.safeParse(order.status);
      return snapshot.success && status.success
        ? [{ ...order, status: status.data, snapshot: snapshot.data }]
        : [];
    }),
    invalidFilter: false,
  } as const;
}

export async function listAcceptedProductionLines(
  headers: Headers,
  businessDateInput: unknown,
) {
  if (!(await readAdminSession(headers))) return null;
  const businessDate = dateFilterSchema.safeParse(businessDateInput);
  if (!businessDate.success) return undefined;
  const rows = await getDatabase()
    .select({
      reference: commerceOrders.reference,
      snapshot: commerceOrders.snapshot,
    })
    .from(commerceOrders)
    .where(
      and(
        eq(commerceOrders.status, 'accepted'),
        sql`${commerceOrders.snapshot}->'fulfilment'->>'businessDate' = ${businessDate.data}`,
      ),
    );
  return rows.flatMap(({ reference, snapshot: rawSnapshot }) => {
    const snapshot = orderSnapshotSchema.safeParse(rawSnapshot);
    return snapshot.success
      ? snapshot.data.lines.map((line) => ({
          reference,
          slug: line.slug,
          variantId: line.variantId,
          productName: line.productName,
          variantName: line.variantName,
          quantity: line.quantity,
        }))
      : [];
  });
}

export async function readAdminOrder(headers: Headers, orderIdInput: string) {
  if (!(await readAdminSession(headers))) return null;
  const orderId = z.uuid().safeParse(orderIdInput);
  if (!orderId.success) return undefined;
  const db = getDatabase();
  const [order] = await db
    .select()
    .from(commerceOrders)
    .where(eq(commerceOrders.id, orderId.data));
  if (!order) return undefined;
  const snapshot = orderSnapshotSchema.safeParse(order.snapshot);
  const status = orderStatusSchema.safeParse(order.status);
  if (!snapshot.success || !status.success) return undefined;
  const events = await db
    .select()
    .from(commerceOrderEvents)
    .where(eq(commerceOrderEvents.orderId, order.id))
    .orderBy(desc(commerceOrderEvents.occurredAt));
  const parsedEvents = events.map((event) => orderEventSchema.safeParse(event));
  if (parsedEvents.some((event) => !event.success)) return undefined;
  return {
    ...order,
    status: status.data,
    snapshot: snapshot.data,
    events: parsedEvents.flatMap((event) =>
      event.success ? [event.data] : [],
    ),
  };
}

const mutationSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('transition'), status: orderStatusSchema }),
  z.object({
    action: z.literal('note'),
    note: z.string().trim().min(1).max(1000),
  }),
]);

const orderEventSchema = z.object({
  id: z.uuid(),
  orderId: z.uuid(),
  actorId: z.string().min(1),
  kind: z.enum(['status', 'note']),
  fromStatus: orderStatusSchema.nullable(),
  toStatus: orderStatusSchema.nullable(),
  note: z.string().max(1000).nullable(),
  occurredAt: z.date(),
});

const allowedTransitions: Record<OrderStatus, readonly OrderStatus[]> = {
  pending: ['accepted', 'cancelled'],
  accepted: ['ready', 'cancelled'],
  ready: ['completed', 'cancelled'],
  completed: [],
  cancelled: [],
};

export async function changeAdminOrder(
  request: Request,
  orderIdInput: string,
  input: unknown,
  now = new Date(),
) {
  const session = await readAdminMutationSession(request);
  if (!session) return { ok: false as const, code: 'unauthorised' as const };
  const orderId = z.uuid().safeParse(orderIdInput);
  const parsed = mutationSchema.safeParse(input);
  if (!orderId.success || !parsed.success)
    return { ok: false as const, code: 'invalid' as const };

  return getDatabase().transaction(async (tx) => {
    const [order] = await tx
      .select()
      .from(commerceOrders)
      .where(eq(commerceOrders.id, orderId.data))
      .for('update');
    if (!order) return { ok: false as const, code: 'missing' as const };
    const [latestEvent] = await tx
      .select({ occurredAt: commerceOrderEvents.occurredAt })
      .from(commerceOrderEvents)
      .where(eq(commerceOrderEvents.orderId, order.id))
      .orderBy(desc(commerceOrderEvents.occurredAt))
      .limit(1);
    const occurredAt =
      latestEvent && latestEvent.occurredAt >= now
        ? new Date(latestEvent.occurredAt.getTime() + 1)
        : now;

    if (parsed.data.action === 'note') {
      await tx.insert(commerceOrderEvents).values({
        id: randomUUID(),
        orderId: order.id,
        actorId: session.user.id,
        kind: 'note',
        note: parsed.data.note,
        occurredAt,
      });
      return { ok: true as const, status: order.status as OrderStatus };
    }

    const current = order.status as OrderStatus;
    const next = parsed.data.status;
    if (current === 'cancelled' && next === 'cancelled')
      return { ok: true as const, status: current, changed: false as const };
    if (!allowedTransitions[current].includes(next))
      return { ok: false as const, code: 'invalid-transition' as const };
    if (next === 'cancelled') {
      const released = await releaseFulfilmentSlotInTransaction(
        tx,
        order.id,
        occurredAt,
      );
      if (!released.ok)
        throw new Error('Order fulfilment allocation is missing.');
      await releaseProductionCapacityInTransaction(tx, order.id, occurredAt);
    }
    if (next === 'accepted')
      await confirmProductionCapacityInTransaction(tx, order.id, occurredAt);
    await tx
      .update(commerceOrders)
      .set({ status: next })
      .where(eq(commerceOrders.id, order.id));
    await tx.insert(commerceOrderEvents).values({
      id: randomUUID(),
      orderId: order.id,
      actorId: session.user.id,
      kind: 'status',
      fromStatus: current,
      toStatus: next,
      occurredAt,
    });
    return { ok: true as const, status: next, changed: true as const };
  });
}
