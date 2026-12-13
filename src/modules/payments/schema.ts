import { sql } from 'drizzle-orm';
import {
  check,
  integer,
  pgTable,
  text,
  timestamp,
  unique,
} from 'drizzle-orm/pg-core';

export const stripePaymentAttempts = pgTable(
  'stripe_payment_attempts',
  {
    id: text().primaryKey(),
    orderId: text('order_id').notNull(),
    idempotencyKey: text('idempotency_key').notNull().unique(),
    providerSessionId: text('provider_session_id'),
    checkoutUrl: text('checkout_url'),
    status: text().notNull().default('creating'),
    amountPence: integer('amount_pence').notNull(),
    currency: text().notNull().default('gbp'),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique('stripe_payment_attempts_order_id_unique').on(table.orderId),
    unique('stripe_payment_attempts_session_id_unique').on(
      table.providerSessionId,
    ),
    check(
      'stripe_payment_attempts_status',
      sql`${table.status} in ('creating', 'open', 'failed')`,
    ),
    check('stripe_payment_attempts_amount', sql`${table.amountPence} > 0`),
    check('stripe_payment_attempts_currency', sql`${table.currency} = 'gbp'`),
    check(
      'stripe_payment_attempts_test_session',
      sql`${table.providerSessionId} is null or ${table.providerSessionId} like 'cs_test_%'`,
    ),
    check(
      'stripe_payment_attempts_checkout_url',
      sql`${table.checkoutUrl} is null or ${table.checkoutUrl} like 'https://checkout.stripe.com/%'`,
    ),
  ],
);
