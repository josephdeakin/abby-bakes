import { sql } from 'drizzle-orm';
import {
  check,
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
} from 'drizzle-orm/pg-core';
import type { OrderSnapshot } from './shared.ts';

export type { OrderSnapshot } from './shared.ts';

export const commerceOrders = pgTable(
  'commerce_orders',
  {
    id: text().primaryKey(),
    reference: text().notNull().unique(),
    quoteId: text('quote_id').notNull(),
    allocationId: text('allocation_id').notNull(),
    confirmationTokenHash: text('confirmation_token_hash').notNull().unique(),
    status: text().notNull().default('pending'),
    paymentStatus: text('payment_status').notNull().default('unpaid'),
    snapshot: jsonb().$type<OrderSnapshot>().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique('commerce_orders_quote_id_unique').on(table.quoteId),
    check(
      'commerce_orders_status',
      sql`${table.status} in ('pending', 'accepted', 'ready', 'completed', 'cancelled')`,
    ),
    check(
      'commerce_orders_payment_status',
      sql`${table.paymentStatus} in ('unpaid')`,
    ),
  ],
);

export const commerceOrderEvents = pgTable(
  'commerce_order_events',
  {
    id: text().primaryKey(),
    orderId: text('order_id')
      .notNull()
      .references(() => commerceOrders.id, { onDelete: 'cascade' }),
    actorId: text('actor_id').notNull(),
    kind: text().notNull(),
    fromStatus: text('from_status'),
    toStatus: text('to_status'),
    note: text(),
    occurredAt: timestamp('occurred_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('commerce_order_events_order_time_idx').on(
      table.orderId,
      table.occurredAt,
    ),
    check(
      'commerce_order_events_kind',
      sql`${table.kind} in ('status', 'note')`,
    ),
    check(
      'commerce_order_events_shape',
      sql`(${table.kind} = 'status' and ${table.fromStatus} is not null and ${table.toStatus} is not null and ${table.note} is null) or (${table.kind} = 'note' and ${table.fromStatus} is null and ${table.toStatus} is null and ${table.note} is not null)`,
    ),
  ],
);

export const commerceOrderIdempotency = pgTable(
  'commerce_order_idempotency',
  {
    key: text().primaryKey(),
    payloadHash: text('payload_hash').notNull(),
    orderId: text('order_id')
      .notNull()
      .references(() => commerceOrders.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check(
      'commerce_order_idempotency_hash',
      sql`length(${table.payloadHash}) = 64`,
    ),
  ],
);
