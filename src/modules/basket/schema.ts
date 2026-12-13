import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';
import type { QuoteFulfilment, QuoteLine } from './shared.ts';

export type { QuoteFulfilment, QuoteLine } from './shared.ts';

export const basketQuotes = pgTable(
  'basket_quotes',
  {
    id: text().primaryKey(),
    status: text().notNull(),
    lines: jsonb().$type<QuoteLine[]>().notNull(),
    fulfilment: jsonb().$type<QuoteFulfilment>().notNull(),
    itemsSubtotal: integer('items_subtotal_pence').notNull(),
    total: integer('total_pence').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    confirmedAt: timestamp('confirmed_at', { withTimezone: true }),
  },
  (table) => [
    check(
      'basket_quotes_status',
      sql`${table.status} in ('pending', 'confirmed')`,
    ),
    check('basket_quotes_total_nonnegative', sql`${table.total} >= 0`),
    index('basket_quotes_expiry_idx').on(table.expiresAt),
  ],
);
