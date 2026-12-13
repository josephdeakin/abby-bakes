import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const categories = pgTable('catalogue_categories', {
  id: text().primaryKey(),
  name: text().notNull(),
  position: integer().notNull().default(0),
  archived: boolean().notNull().default(false),
});

export const products = pgTable(
  'catalogue_products',
  {
    slug: text().primaryKey(),
    name: text().notNull(),
    categoryId: text('category_id')
      .notNull()
      .references(() => categories.id),
    description: text().notNull(),
    published: boolean().notNull().default(false),
    archived: boolean().notNull().default(false),
    position: integer().notNull().default(0),
    images: jsonb().notNull(),
    featuredImageIndex: integer('featured_image_index'),
  },
  (table) => [
    index('catalogue_products_category_idx').on(table.categoryId),
    check(
      'catalogue_products_gallery',
      sql`case when jsonb_typeof(${table.images}) = 'array' then not ${table.published} or jsonb_array_length(${table.images}) > 0 else false end`,
    ),
    check(
      'catalogue_products_archive',
      sql`not (${table.published} and ${table.archived})`,
    ),
    check(
      'catalogue_products_featured_image_index',
      sql`${table.featuredImageIndex} >= 0 and ${table.featuredImageIndex} < jsonb_array_length(${table.images})`,
    ),
  ],
);

export const availability = pgEnum('catalogue_variant_availability', [
  'available',
  'sold-out',
]);

export const variants = pgTable(
  'catalogue_variants',
  {
    productSlug: text('product_slug')
      .notNull()
      .references(() => products.slug),
    id: text().notNull(),
    name: text().notNull(),
    price: integer('price_pence').notNull(),
    availability: availability().notNull(),
    archived: boolean().notNull().default(false),
    position: integer().notNull().default(0),
  },
  (table) => [
    primaryKey({ columns: [table.productSlug, table.id] }),
    check('catalogue_variants_price_nonnegative', sql`${table.price} >= 0`),
  ],
);

export const catalogueAudit = pgTable('catalogue_audit', {
  id: serial().primaryKey(),
  actorId: text().notNull(),
  operation: text().notNull(),
  entityId: text().notNull(),
  before: jsonb(),
  after: jsonb().notNull(),
  occurredAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});

export const foodInformation = pgTable(
  'catalogue_food_information',
  {
    productSlug: text()
      .primaryKey()
      .references(() => products.slug),
    ingredients: text().notNull(),
    source: text().notNull(),
    allergens: jsonb().notNull(),
    revision: integer().notNull(),
    approvedBy: text(),
    approvedAt: timestamp({ withTimezone: true }),
  },
  (table) => [
    check('catalogue_food_revision_positive', sql`${table.revision} > 0`),
    check(
      'catalogue_food_approval_complete',
      sql`(${table.approvedBy} is null and ${table.approvedAt} is null)
        or (${table.approvedBy} is not null and ${table.approvedAt} is not null
          and length(btrim(${table.ingredients})) > 0 and length(btrim(${table.source})) > 0)`,
    ),
    check(
      'catalogue_food_allergen_array',
      sql`jsonb_typeof(${table.allergens}) = 'array'`,
    ),
  ],
);
