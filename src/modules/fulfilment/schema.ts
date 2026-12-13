import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  integer,
  index,
  jsonb,
  pgTable,
  primaryKey,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const fulfilmentMethods = pgTable(
  'fulfilment_methods',
  {
    id: text().primaryKey(),
    name: text().notNull(),
    enabled: boolean().notNull().default(false),
    feePence: integer('fee_pence').notNull().default(0),
    minimumSubtotalPence: integer('minimum_subtotal_pence')
      .notNull()
      .default(0),
    eligibleOutwardCodes: text('eligible_outward_codes')
      .array()
      .notNull()
      .default([]),
    revision: integer().notNull().default(1),
  },
  (table) => [
    check(
      'fulfilment_methods_id',
      sql`${table.id} in ('collection', 'local', 'postage')`,
    ),
    check('fulfilment_methods_fee_nonnegative', sql`${table.feePence} >= 0`),
    check(
      'fulfilment_methods_minimum_nonnegative',
      sql`${table.minimumSubtotalPence} >= 0`,
    ),
    check('fulfilment_methods_revision_positive', sql`${table.revision} > 0`),
  ],
);

export const fulfilmentAudit = pgTable('fulfilment_audit', {
  id: serial().primaryKey(),
  actorId: text().notNull(),
  methodId: text().notNull(),
  before: jsonb(),
  after: jsonb().notNull(),
  occurredAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});

export const fulfilmentScheduleSettings = pgTable(
  'fulfilment_schedule_settings',
  {
    methodId: text('method_id')
      .primaryKey()
      .references(() => fulfilmentMethods.id, { onDelete: 'cascade' }),
    minimumNoticeMinutes: integer('minimum_notice_minutes').notNull(),
    bookingCutoffMinutes: integer('booking_cutoff_minutes').notNull(),
    maximumDaysAhead: integer('maximum_days_ahead').notNull(),
    slotCapacity: integer('slot_capacity').notNull(),
  },
  (table) => [
    check(
      'fulfilment_schedule_notice_nonnegative',
      sql`${table.minimumNoticeMinutes} >= 0`,
    ),
    check(
      'fulfilment_schedule_cutoff_nonnegative',
      sql`${table.bookingCutoffMinutes} >= 0`,
    ),
    check(
      'fulfilment_schedule_days_positive',
      sql`${table.maximumDaysAhead} between 1 and 365`,
    ),
    check(
      'fulfilment_schedule_capacity_positive',
      sql`${table.slotCapacity} > 0`,
    ),
  ],
);

export const fulfilmentBlackouts = pgTable(
  'fulfilment_blackouts',
  {
    methodId: text('method_id')
      .notNull()
      .references(() => fulfilmentMethods.id, { onDelete: 'cascade' }),
    businessDate: date('business_date').notNull(),
    reason: text().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.methodId, table.businessDate] }),
    check(
      'fulfilment_blackout_reason',
      sql`length(btrim(${table.reason})) > 0`,
    ),
  ],
);

export const fulfilmentSlots = pgTable(
  'fulfilment_slots',
  {
    id: text().primaryKey(),
    methodId: text('method_id')
      .notNull()
      .references(() => fulfilmentMethods.id),
    businessDate: date('business_date').notNull(),
    localStart: text('local_start').notNull(),
    localEnd: text('local_end').notNull(),
    startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
    endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
    capacity: integer().notNull(),
    reservedCount: integer('reserved_count').notNull().default(0),
  },
  (table) => [
    index('fulfilment_slots_method_date_start_idx').on(
      table.methodId,
      table.businessDate,
      table.startsAt,
    ),
    check('fulfilment_slots_capacity_positive', sql`${table.capacity} > 0`),
    check(
      'fulfilment_slots_reservations_bounded',
      sql`${table.reservedCount} between 0 and ${table.capacity}`,
    ),
    check(
      'fulfilment_slots_time_order',
      sql`${table.startsAt} < ${table.endsAt}`,
    ),
    check(
      'fulfilment_slots_local_order',
      sql`${table.localStart} < ${table.localEnd}`,
    ),
  ],
);

export const fulfilmentAllocations = pgTable(
  'fulfilment_allocations',
  {
    id: text().primaryKey(),
    reservationKey: text('reservation_key').notNull().unique(),
    slotId: text('slot_id')
      .notNull()
      .references(() => fulfilmentSlots.id),
    status: text().notNull().default('active'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    releasedAt: timestamp('released_at', { withTimezone: true }),
  },
  (table) => [
    index('fulfilment_allocations_slot_status_idx').on(
      table.slotId,
      table.status,
    ),
    check(
      'fulfilment_allocations_status',
      sql`${table.status} in ('active', 'released')`,
    ),
    check(
      'fulfilment_allocations_release_time',
      sql`(${table.status} = 'active' and ${table.releasedAt} is null) or (${table.status} = 'released' and ${table.releasedAt} is not null)`,
    ),
  ],
);
