import { connectDatabase } from '../../infrastructure/db/connection.server.ts';
import { demoCategories, demoProducts } from './demo-data.server.ts';
import { categories, products, variants } from './schema.ts';

export async function seedDemoCatalogue(
  db: ReturnType<typeof connectDatabase>,
) {
  await db.transaction(async (tx) => {
    await tx
      .insert(categories)
      .values(
        demoCategories.map(([id, name], position) => ({ id, name, position })),
      )
      .onConflictDoNothing({ target: categories.id });

    for (const [position, product] of demoProducts.entries()) {
      const featuredImageIndex = product.images.findIndex(
        ({ src }) => src === product.featuredImage?.src,
      );
      const inserted = await tx
        .insert(products)
        .values({
          slug: product.slug,
          name: product.name,
          categoryId: product.category,
          description: product.description,
          published: true,
          position,
          images: product.images,
          featuredImageIndex:
            featuredImageIndex === -1 ? null : featuredImageIndex,
        })
        .onConflictDoNothing({ target: products.slug })
        .returning({ slug: products.slug });

      if (inserted.length) {
        await tx.insert(variants).values(
          product.variants.map((variant, position) => ({
            ...variant,
            productSlug: product.slug,
            position,
          })),
        );
      }
    }
  });
}

if (import.meta.main) {
  const db = connectDatabase();
  try {
    await seedDemoCatalogue(db);
    console.log('Demo catalogue seed complete.');
  } finally {
    await db.$client.end();
  }
}
