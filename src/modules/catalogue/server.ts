import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { getDatabase } from '../../infrastructure/db/connection.server.ts';
import { categories, products, variants } from './schema.ts';
import type { Product, Variant } from './shared.ts';

type PublishedProduct = Omit<Product, 'variants'> & {
  categoryName: string;
  variants: [Variant, ...Variant[]];
};

const image = z.object({
  src: z.string().min(1),
  alt: z.string(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
});
const imageGallery = z.tuple([image], image);

export async function readCatalogue(db = getDatabase()) {
  const [categoryRows, rows] = await Promise.all([
    db
      .select({ id: categories.id, name: categories.name })
      .from(categories)
      .orderBy(categories.position, categories.id),
    db
      .select({
        product: products,
        variant: variants,
        categoryName: categories.name,
      })
      .from(products)
      .innerJoin(categories, eq(products.categoryId, categories.id))
      .innerJoin(variants, eq(products.slug, variants.productSlug))
      .where(eq(products.published, true))
      .orderBy(
        products.position,
        products.slug,
        variants.position,
        variants.id,
      ),
  ]);

  const published = new Map<string, PublishedProduct>();
  for (const { product, variant, categoryName } of rows) {
    const box = {
      id: variant.id,
      name: variant.name,
      price: variant.price,
      availability: variant.availability,
    };
    const existing = published.get(product.slug);
    if (existing) {
      existing.variants.push(box);
      continue;
    }

    const images = imageGallery.parse(product.images);
    const featuredImage =
      product.featuredImageIndex === null
        ? undefined
        : images[product.featuredImageIndex];
    published.set(product.slug, {
      slug: product.slug,
      name: product.name,
      category: product.categoryId,
      categoryName,
      description: product.description,
      images,
      variants: [box],
      ...(featuredImage && { featuredImage }),
    });
  }

  return { categories: categoryRows, products: [...published.values()] };
}
