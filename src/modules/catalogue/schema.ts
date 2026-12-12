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
  text,
} from 'drizzle-orm/pg-core';

export const categories = pgTable('catalogue_categories', {
  id: text().primaryKey(),
  name: text().notNull(),
  position: integer().notNull().default(0),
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
    position: integer().notNull().default(0),
    images: jsonb().notNull(),
    featuredImageIndex: integer('featured_image_index'),
  },
  (table) => [
    index('catalogue_products_category_idx').on(table.categoryId),
    check(
      'catalogue_products_images_nonempty',
      sql`case when jsonb_typeof(${table.images}) = 'array' then jsonb_array_length(${table.images}) > 0 else false end`,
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
    position: integer().notNull().default(0),
  },
  (table) => [
    primaryKey({ columns: [table.productSlug, table.id] }),
    check('catalogue_variants_price_nonnegative', sql`${table.price} >= 0`),
  ],
);
