import { sql } from 'drizzle-orm';
import {
  check,
  date,
  integer,
  pgTable,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const productionDailyCapacity = pgTable(
  'production_daily_capacity',
  {
    businessDate: date('business_date').primaryKey(),
    dailyLimit: integer('daily_limit').notNull().default(24),
    reservedUnits: integer('reserved_units').notNull().default(0),
    confirmedUnits: integer('confirmed_units').notNull().default(0),
    updatedBy: text('updated_by'),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check(
      'production_daily_capacity_limit',
      sql`${table.dailyLimit} between 1 and 10000`,
    ),
    check(
      'production_daily_capacity_reserved',
      sql`${table.reservedUnits} >= 0`,
    ),
    check(
      'production_daily_capacity_confirmed',
      sql`${table.confirmedUnits} >= 0`,
    ),
    check(
      'production_daily_capacity_bounded',
      sql`${table.reservedUnits} + ${table.confirmedUnits} <= ${table.dailyLimit}`,
    ),
  ],
);

export const productionCapacityAllocations = pgTable(
  'production_capacity_allocations',
  {
    orderId: text('order_id').primaryKey(),
    businessDate: date('business_date').notNull(),
    units: integer().notNull(),
    status: text().notNull().default('reserved'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check('production_capacity_allocation_units', sql`${table.units} > 0`),
    check(
      'production_capacity_allocation_status',
      sql`${table.status} in ('reserved', 'confirmed', 'released')`,
    ),
  ],
);

export const productionCapacityAudit = pgTable(
  'production_capacity_audit',
  {
    id: text().primaryKey(),
    actorId: text('actor_id').notNull(),
    businessDate: date('business_date').notNull(),
    previousLimit: integer('previous_limit'),
    nextLimit: integer('next_limit').notNull(),
    occurredAt: timestamp('occurred_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check(
      'production_capacity_audit_next_limit',
      sql`${table.nextLimit} between 1 and 10000`,
    ),
    check(
      'production_capacity_audit_previous_limit',
      sql`${table.previousLimit} is null or ${table.previousLimit} between 1 and 10000`,
    ),
  ],
);
