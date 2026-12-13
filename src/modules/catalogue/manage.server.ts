import { randomUUID } from 'node:crypto';
import { and, eq, ne } from 'drizzle-orm';
import { z } from 'zod';
import { readBoundedMultipart } from '../../infrastructure/http/multipart.server.ts';
import { readUrlEncodedForm } from '../../infrastructure/http/form.server.ts';
import { getDatabase } from '../../infrastructure/db/connection.server.ts';
import { readAdminMutationSession } from '../identity/server.ts';
import { demoProducts } from './demo-data.server.ts';
import {
  changeFoodInformation,
  hasApprovedFoodInformation,
  isFoodInformationChange,
} from './food.server.ts';
import {
  getProductImageStorage,
  imageGallery,
  maxProductImageBytes,
  maxProductImages,
  prepareProductImage,
  productImageList,
  ProductImageStorageUnavailable,
} from './images.server.ts';
import { catalogueAudit, categories, products, variants } from './schema.ts';

const previewGalleries = new Map(
  demoProducts.map((product) => [product.slug, product]),
);
export const previewImageOptions = demoProducts.map(({ slug, name }) => ({
  value: slug,
  label: name,
}));

const cataloguePath = '/admin/catalogue/';
const categoriesPath = `${cataloguePath}categories/`;
const productPath = (slug: string) => `${cataloguePath}products/${slug}/`;
const productImagesPath = (slug: string) => `${productPath(slug)}images/`;

const key = z
  .string()
  .trim()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, {
    error: 'Use lowercase letters, numbers and single hyphens for the ID.',
  })
  .max(80);
const name = z.string().trim().min(1, 'Enter a name.').max(120);
const description = z.string().trim().min(1, 'Enter a description.').max(1500);
const price = z
  .string()
  .trim()
  .regex(/^\d{1,8}(?:\.\d{1,2})?$/, {
    error: 'Enter a GBP price such as 12.50.',
  })
  .transform((input) => {
    const [whole, fraction = ''] = input.split('.');
    return Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  })
  .pipe(z.number().int().min(0).max(2_147_483_647));

const productFields = {
  slug: key,
  name,
  categoryId: key,
  description,
  gallery: z
    .string()
    .refine(
      (choice) =>
        ['keep', 'none'].includes(choice) || previewGalleries.has(choice),
      'Choose an existing demo gallery.',
    ),
};
const variantFields = {
  slug: key,
  id: key,
  name,
  price,
  availability: z.enum(['available', 'sold-out']),
};

const catalogueChange = z.discriminatedUnion('operation', [
  z.object({ operation: z.literal('create-category'), id: key, name }),
  z.object({ operation: z.literal('rename-category'), id: key, name }),
  z.object({
    operation: z.literal(['archive-category', 'restore-category']),
    id: key,
  }),
  z.object({ operation: z.literal('create-product'), ...productFields }),
  z.object({ operation: z.literal('edit-product'), ...productFields }),
  z.object({
    operation: z.literal([
      'publish-product',
      'unpublish-product',
      'archive-product',
      'restore-product',
    ]),
    slug: key,
  }),
  z.object({ operation: z.literal('create-variant'), ...variantFields }),
  z.object({ operation: z.literal('edit-variant'), ...variantFields }),
  z.object({
    operation: z.literal(['archive-variant', 'restore-variant']),
    slug: key,
    id: key,
  }),
]);

type Change = z.infer<typeof catalogueChange>;
type Transaction = Parameters<
  Parameters<ReturnType<typeof getDatabase>['transaction']>[0]
>[0];
type Success = { ok: true; location: string };
type Failure = {
  ok: false;
  status: 400 | 403 | 404 | 409 | 413 | 415 | 503;
  message: string;
};

const success = (location: string): Success => ({ ok: true, location });
const failure = (status: Failure['status'], message: string): Failure => ({
  ok: false,
  status,
  message,
});
const missing = (kind: string) =>
  failure(404, `That ${kind} could not be found.`);

async function record(
  tx: Transaction,
  actorId: string,
  operation: string,
  entityId: string,
  before: object | null,
  after: object,
) {
  await tx
    .insert(catalogueAudit)
    .values({ actorId, operation, entityId, before, after });
}

async function lockedCategory(tx: Transaction, id: string) {
  const [category] = await tx
    .select()
    .from(categories)
    .where(eq(categories.id, id))
    .for('update');
  return category;
}

async function changeCategory(
  tx: Transaction,
  actor: string,
  change: Extract<Change, { operation: `${string}-category` }>,
) {
  const { operation, id } = change;
  if (operation === 'create-category') {
    const [created] = await tx
      .insert(categories)
      .values({ id, name: change.name })
      .onConflictDoNothing()
      .returning();
    if (!created) return failure(409, 'This category ID is already in use.');
    await record(tx, actor, operation, id, null, created);
    return success(categoriesPath);
  }

  const before = await lockedCategory(tx, id);
  if (!before) return missing('category');
  if (operation === 'rename-category' && before.archived) {
    return failure(409, 'Restore this category before editing it.');
  }
  if (operation === 'archive-category') {
    const [inUse] = await tx
      .select({ slug: products.slug })
      .from(products)
      .where(and(eq(products.categoryId, id), eq(products.archived, false)))
      .limit(1);
    if (inUse)
      return failure(
        409,
        'Move or archive the products in this category first.',
      );
  }
  const fields =
    operation === 'rename-category'
      ? { name: change.name }
      : { archived: operation === 'archive-category' };
  const [after] = await tx
    .update(categories)
    .set(fields)
    .where(eq(categories.id, id))
    .returning();
  await record(tx, actor, operation, id, before, after);
  return success(categoriesPath);
}

async function activeVariant(tx: Transaction, slug: string, exclude?: string) {
  const [variant] = await tx
    .select({ id: variants.id })
    .from(variants)
    .where(
      and(
        eq(variants.productSlug, slug),
        eq(variants.archived, false),
        exclude ? ne(variants.id, exclude) : undefined,
      ),
    )
    .limit(1);
  return variant;
}

function galleryFields(choice: string) {
  const gallery = previewGalleries.get(choice);
  return {
    images: gallery?.images ?? [],
    featuredImageIndex: gallery?.featuredImage
      ? gallery.images.findIndex(
          (image) => image.src === gallery.featuredImage?.src,
        )
      : null,
  };
}

async function changeProduct(
  tx: Transaction,
  actor: string,
  change: Exclude<Change, { operation: `${string}-category` }>,
) {
  const { operation, slug } = change;
  let restoreCategoryId: string | undefined;
  // Category locks precede product locks when assigning a product to a category.
  if (operation === 'create-product' || operation === 'edit-product') {
    const category = await lockedCategory(tx, change.categoryId);
    if (!category || category.archived)
      return failure(409, 'Choose an active category.');
  }

  if (operation === 'restore-product') {
    const [archivedProduct] = await tx
      .select({ categoryId: products.categoryId })
      .from(products)
      .where(and(eq(products.slug, slug), eq(products.archived, true)));
    if (!archivedProduct)
      return failure(409, 'Only archived products can be restored.');
    restoreCategoryId = archivedProduct.categoryId;
    const category = await lockedCategory(tx, restoreCategoryId);
    if (!category || category.archived)
      return failure(409, 'Restore this product’s category first.');
  }

  if (operation === 'create-product') {
    const [created] = await tx
      .insert(products)
      .values({
        slug,
        name: change.name,
        categoryId: change.categoryId,
        description: change.description,
        ...galleryFields(change.gallery),
      })
      .onConflictDoNothing()
      .returning();
    if (!created) return failure(409, 'This product ID is already in use.');
    await record(tx, actor, operation, slug, null, created);
    return success(productPath(slug));
  }

  // Serialize publication, edits and variant changes for each product.
  const [before] = await tx
    .select()
    .from(products)
    .where(eq(products.slug, slug))
    .for('update');
  if (!before) return missing('product');

  if (operation === 'restore-product') {
    if (!before.archived || before.categoryId !== restoreCategoryId) {
      return failure(409, 'This product changed. Reload before restoring it.');
    }
  } else if (before.archived) {
    return failure(409, 'Restore this product before making changes.');
  }

  if ('id' in change) return changeVariant(tx, actor, change, before.published);

  let fields: Partial<typeof products.$inferInsert>;
  if (operation === 'edit-product') {
    if (before.published && change.gallery === 'none') {
      return failure(
        409,
        'Unpublish this product before removing its gallery.',
      );
    }
    fields = {
      name: change.name,
      categoryId: change.categoryId,
      description: change.description,
      ...(change.gallery !== 'keep' && galleryFields(change.gallery)),
    };
  } else if (operation === 'publish-product') {
    if (!imageGallery.safeParse(before.images).success)
      return failure(409, 'Choose a demo gallery before publishing.');
    if (!(await activeVariant(tx, slug)))
      return failure(409, 'Add at least one active variant before publishing.');
    fields = { published: true };
  } else {
    fields = {
      published: false,
      ...(operation === 'archive-product' && { archived: true }),
      ...(operation === 'restore-product' && { archived: false }),
    };
  }
  const [after] = await tx
    .update(products)
    .set(fields)
    .where(eq(products.slug, slug))
    .returning();
  await record(tx, actor, operation, slug, before, after);
  return success(productPath(slug));
}

async function changeVariant(
  tx: Transaction,
  actor: string,
  change: Extract<Change, { operation: `${string}-variant` }>,
  published: boolean,
) {
  const { operation, slug, id } = change;
  const entityId = `${slug}/${id}`;
  if (operation === 'create-variant') {
    const [created] = await tx
      .insert(variants)
      .values({
        productSlug: slug,
        id,
        name: change.name,
        price: change.price,
        availability: change.availability,
      })
      .onConflictDoNothing()
      .returning();
    if (!created)
      return failure(
        409,
        'This variant ID is already in use for this product.',
      );
    await record(tx, actor, operation, entityId, null, created);
    return success(productPath(slug));
  }
  const match = and(eq(variants.productSlug, slug), eq(variants.id, id));
  const [before] = await tx.select().from(variants).where(match);
  if (!before) return missing('variant');
  if (operation === 'edit-variant' && before.archived) {
    return failure(409, 'Restore this variant before editing it.');
  }
  if (
    operation === 'archive-variant' &&
    published &&
    !before.archived &&
    !(await activeVariant(tx, slug, id))
  ) {
    return failure(
      409,
      'A published product needs at least one active variant.',
    );
  }
  const fields =
    operation === 'edit-variant'
      ? {
          name: change.name,
          price: change.price,
          availability: change.availability,
        }
      : { archived: operation === 'archive-variant' };
  const [after] = await tx
    .update(variants)
    .set(fields)
    .where(match)
    .returning();
  await record(tx, actor, operation, entityId, before, after);
  return success(productPath(slug));
}

export async function changeCatalogue(request: Request) {
  const session = await readAdminMutationSession(request);
  if (!session)
    return failure(403, 'An authorised administrator session is required.');
  const form = await readUrlEncodedForm(request);
  if (!form.ok) return form;
  const { fields } = form;
  const operation = fields.get('operation');
  if (isFoodInformationChange(operation))
    return changeFoodInformation(fields, session.user.id);
  if (operation === 'save-product-images')
    return saveProductImages(fields, session.user.id);
  if (operation === 'publish-live-product') {
    const slug = key.safeParse(fields.get('slug'));
    if (!slug.success) return failure(400, 'Choose a valid product.');
    if (!(await hasApprovedFoodInformation([slug.data], 'publication'))) {
      return failure(
        409,
        'Approve food information before publishing this product for live sales.',
      );
    }
    return failure(403, 'Live publication is disabled.');
  }
  const result = catalogueChange.safeParse(Object.fromEntries(fields));
  if (!result.success)
    return failure(
      400,
      result.error.issues[0]?.message ?? 'Check the form and try again.',
    );
  const change = result.data;
  return getDatabase().transaction(async (tx) => {
    if (!('slug' in change)) return changeCategory(tx, session.user.id, change);
    return changeProduct(tx, session.user.id, change);
  });
}

function readImageList(value: string | null) {
  if (!value || value.length > 24_000) return null;
  try {
    const parsed: unknown = JSON.parse(value);
    const result = productImageList.safeParse(parsed);
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}

async function saveProductImages(fields: URLSearchParams, actorId: string) {
  const slug = key.safeParse(fields.get('slug'));
  const expectedImages = readImageList(fields.get('expectedImages'));
  const images = readImageList(fields.get('images'));
  if (!slug.success || !expectedImages || !images)
    return failure(400, 'Review the image list and try again.');

  const result = await getDatabase().transaction(async (tx) => {
    const [before] = await tx
      .select()
      .from(products)
      .where(eq(products.slug, slug.data))
      .for('update');
    if (!before) return missing('product');
    if (before.archived)
      return failure(409, 'Restore this product before changing its images.');
    const stored = productImageList.safeParse(before.images);
    if (!stored.success)
      return failure(409, 'The stored image list is invalid.');
    if (JSON.stringify(stored.data) !== JSON.stringify(expectedImages))
      return failure(409, 'Images have changed. Reload before saving.');
    if (before.published && images.length === 0)
      return failure(409, 'A published product needs at least one image.');
    const current = new Map(stored.data.map((image) => [image.src, image]));
    for (const image of images) {
      const existing = current.get(image.src);
      if (
        !existing ||
        image.width !== existing.width ||
        image.height !== existing.height
      )
        return failure(400, 'Only the order and alt text can be changed here.');
    }
    const previousFeatured =
      before.featuredImageIndex === null
        ? undefined
        : stored.data[before.featuredImageIndex];
    const featuredImageIndex = previousFeatured
      ? images.findIndex(({ src }) => src === previousFeatured.src)
      : -1;
    const [after] = await tx
      .update(products)
      .set({
        images,
        featuredImageIndex: featuredImageIndex < 0 ? null : featuredImageIndex,
      })
      .where(eq(products.slug, slug.data))
      .returning();
    await record(tx, actorId, 'save-product-images', slug.data, before, after);
    return success(productImagesPath(slug.data));
  });

  if (result.ok) {
    const retained = new Set(images.map(({ src }) => src));
    const removedKeys = expectedImages
      .filter(
        ({ src }) => src.startsWith('/product-images/') && !retained.has(src),
      )
      .map(({ src }) => src.slice('/product-images/'.length, -'.webp'.length));
    if (removedKeys.length) {
      try {
        const storage = getProductImageStorage();
        await Promise.all(
          removedKeys.map((imageKey) => storage.remove(imageKey)),
        );
      } catch {
        console.error('A removed product image could not be cleaned up.');
      }
    }
  }
  return result;
}

export async function uploadProductImage(
  request: Request,
  productSlug: string,
) {
  const session = await readAdminMutationSession(request);
  if (!session)
    return failure(403, 'An authorised administrator session is required.');
  const slug = key.safeParse(productSlug);
  if (!slug.success) return failure(404, 'That product could not be found.');
  const parsed = await readBoundedMultipart(request);
  if (!parsed.ok) return failure(parsed.status, parsed.message);
  const file = parsed.form.get('image');
  const alt = z
    .string()
    .trim()
    .min(1)
    .max(250)
    .safeParse(parsed.form.get('alt'));
  if (!(file instanceof File) || !alt.success)
    return failure(400, 'Choose an image and enter its alt text.');
  if (file.size === 0 || file.size > maxProductImageBytes)
    return failure(413, 'Choose an image smaller than 8 MB.');
  let storage: ReturnType<typeof getProductImageStorage>;
  try {
    storage = getProductImageStorage();
  } catch (error) {
    if (error instanceof ProductImageStorageUnavailable)
      return failure(503, 'Product image storage is not configured.');
    throw error;
  }
  const prepared = await prepareProductImage(
    new Uint8Array(await file.arrayBuffer()),
  );
  if (!prepared) return failure(415, 'Use a valid JPEG, PNG or WebP image.');
  const imageKey = randomUUID();
  const uploaded = {
    src: storage.publicUrl(imageKey),
    alt: alt.data,
    width: prepared.width,
    height: prepared.height,
  };
  await storage.put(imageKey, prepared.webp);
  try {
    const result = await getDatabase().transaction(async (tx) => {
      const [before] = await tx
        .select()
        .from(products)
        .where(eq(products.slug, slug.data))
        .for('update');
      if (!before) return missing('product');
      if (before.archived)
        return failure(409, 'Restore this product before adding images.');
      const images = productImageList.safeParse(before.images);
      if (!images.success)
        return failure(409, 'The stored image list is invalid.');
      if (images.data.length >= maxProductImages)
        return failure(
          409,
          `A product can have up to ${maxProductImages} images.`,
        );
      const nextImages = [...images.data, uploaded];
      const [after] = await tx
        .update(products)
        .set({ images: nextImages })
        .where(eq(products.slug, slug.data))
        .returning();
      await record(
        tx,
        session.user.id,
        'upload-product-image',
        slug.data,
        before,
        after,
      );
      return success(productImagesPath(slug.data));
    });
    if (!result.ok) await storage.remove(imageKey);
    return result;
  } catch (error) {
    try {
      await storage.remove(imageKey);
    } catch {
      console.error('A failed product image upload could not be cleaned up.');
    }
    throw error;
  }
}

export async function readAdminCatalogue() {
  const db = getDatabase();
  const [categoryRows, productRows] = await Promise.all([
    db
      .select()
      .from(categories)
      .orderBy(categories.archived, categories.position, categories.name),
    db
      .select({
        slug: products.slug,
        name: products.name,
        published: products.published,
        archived: products.archived,
        category: categories.name,
      })
      .from(products)
      .innerJoin(categories, eq(products.categoryId, categories.id))
      .orderBy(products.archived, products.position, products.name),
  ]);
  return { categories: categoryRows, products: productRows };
}

export async function readAdminProduct(slug: string) {
  const db = getDatabase();
  const [[product], productVariants] = await Promise.all([
    db.select().from(products).where(eq(products.slug, slug)),
    db
      .select()
      .from(variants)
      .where(eq(variants.productSlug, slug))
      .orderBy(variants.archived, variants.position, variants.name),
  ]);
  return product ? { ...product, variants: productVariants } : null;
}
