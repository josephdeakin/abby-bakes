import { boolean, check, pgTable, text, timestamp } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';

export const businessSettings = pgTable(
  'business_settings',
  {
    id: text().primaryKey().default('storefront'),
    contactEmail: text('contact_email'),
    contactPhone: text('contact_phone'),
    contactAddress: text('contact_address'),
    storefrontAvailable: boolean('storefront_available')
      .notNull()
      .default(true),
    updatedBy: text('updated_by'),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check('business_settings_singleton', sql`${table.id} = 'storefront'`),
  ],
);
