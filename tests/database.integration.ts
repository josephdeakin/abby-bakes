import { eq, sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { expect, test } from 'vitest';
import {
  demoCategories,
  demoProducts,
} from '../src/modules/catalogue/demo-data.server';
import { products } from '../src/modules/catalogue/schema';
import { seedDemoCatalogue } from '../src/modules/catalogue/seed.server';
import { readCatalogue } from '../src/modules/catalogue/server';
import { connectTestDatabase } from './test-database';

test('connects to the isolated database and records migrations once', async () => {
  const db = await connectTestDatabase();
  try {
    const options = { migrationsFolder: './drizzle' };
    const journal = sql`select id, hash from drizzle.__drizzle_migrations order by id`;
    await migrate(db, options);
    const applied = await db.execute(journal);
    expect(applied.rows.length).toBeGreaterThan(0);

    await migrate(db, options);
    const repeated = await db.execute(journal);
    expect(repeated.rows).toEqual(applied.rows);
  } finally {
    await db.$client.end();
  }
});

test('seeds the published preview once and preserves changes to existing products', async () => {
  const db = await connectTestDatabase();
  const [firstProduct] = demoProducts;
  const isFirstProduct = eq(products.slug, firstProduct.slug);
  try {
    await migrate(db, { migrationsFolder: './drizzle' });
    await seedDemoCatalogue(db);
    await seedDemoCatalogue(db);

    const catalogue = await readCatalogue(db);
    expect(catalogue.categories).toEqual(
      demoCategories.map(([id, name]) => ({ id, name })),
    );
    expect(catalogue.products).toEqual(
      demoProducts.map((product) => ({
        ...product,
        categoryName: demoCategories.find(
          ([id]) => id === product.category,
        )?.[1],
      })),
    );

    await db.update(products).set({ published: false }).where(isFirstProduct);
    try {
      await seedDemoCatalogue(db);
      const { products: visible } = await readCatalogue(db);
      expect(visible.map(({ slug }) => slug)).toEqual(
        demoProducts.slice(1).map(({ slug }) => slug),
      );
    } finally {
      await db.update(products).set({ published: true }).where(isFirstProduct);
    }
  } finally {
    await db.$client.end();
  }
});
