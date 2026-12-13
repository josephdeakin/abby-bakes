import { and, eq, inArray } from 'drizzle-orm';
import {
  getDatabase,
  type DatabaseTransaction,
} from '../../infrastructure/db/connection.server.ts';
import { imageGallery } from './images.server.ts';
import { categories, products, variants } from './schema.ts';
import type { Product, Variant } from './shared.ts';

type PublishedProduct = Omit<Product, 'variants'> & {
  categoryName: string;
  variants: [Variant, ...Variant[]];
};

export async function readCatalogue(db = getDatabase()) {
  const [categoryRows, rows] = await Promise.all([
    db
      .select({ id: categories.id, name: categories.name })
      .from(categories)
      .where(eq(categories.archived, false))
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
      .where(
        and(
          eq(products.published, true),
          eq(categories.archived, false),
          eq(variants.archived, false),
        ),
      )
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

export async function resolveBasketVariants(
  requested: readonly { slug: string; variantId: string }[],
  db: ReturnType<typeof getDatabase> | DatabaseTransaction = getDatabase(),
  lockRows = false,
) {
  const slugs = [...new Set(requested.map(({ slug }) => slug))];
  if (!slugs.length) return [];
  const query = db
    .select({
      slug: products.slug,
      productName: products.name,
      published: products.published,
      productArchived: products.archived,
      categoryArchived: categories.archived,
      variantId: variants.id,
      variantName: variants.name,
      price: variants.price,
      availability: variants.availability,
      variantArchived: variants.archived,
    })
    .from(products)
    .innerJoin(categories, eq(products.categoryId, categories.id))
    .innerJoin(variants, eq(products.slug, variants.productSlug))
    .where(inArray(products.slug, slugs));
  return lockRows ? query.for('update') : query;
}

export {
  changeCatalogue,
  readAdminCatalogue,
  readAdminProduct,
  previewImageOptions,
  uploadProductImage,
} from './manage.server.ts';

export { readProductImage } from './images.server.ts';
export { maxProductImages, productImageList } from './images.server.ts';

export {
  foodProductKey,
  hasApprovedFoodInformation,
  readAdminFoodInformation,
  readPublishedFoodInformation,
} from './food.server.ts';
