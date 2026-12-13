import { and, eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { getDatabase } from '../../infrastructure/db/connection.server.ts';
import { catalogueAudit, foodInformation, products } from './schema.ts';
import {
  allergenKinds,
  regulatedAllergens,
  specificAllergens,
  type AllergenDeclaration,
} from './shared.ts';

const declaration = z.object({
  allergen: z.enum(regulatedAllergensKeys()),
  kind: z.enum(['contains', 'may-contain']),
  details: z.string().trim().max(250),
});

function regulatedAllergensKeys() {
  return Object.keys(regulatedAllergens).filter(
    (key): key is keyof typeof regulatedAllergens =>
      Object.hasOwn(regulatedAllergens, key),
  );
}

const declarations = z
  .array(declaration)
  .max(28)
  .superRefine((items, context) => {
    const seen = new Set<string>();
    for (const item of items) {
      const key = Object.hasOwn(specificAllergens, item.allergen)
        ? `${item.kind}:${item.allergen}`
        : item.allergen;
      if (seen.has(key)) {
        context.addIssue({
          code: 'custom',
          message: `Check the duplicate declarations for ${regulatedAllergens[item.allergen]}.`,
        });
      }
      seen.add(key);
    }
  });

const draftSchema = z.object({
  ingredients: z.string().trim().max(1500),
  source: z.string().trim().max(500),
  allergens: declarations,
});

const commandSchema = z.discriminatedUnion('operation', [
  z.object({
    operation: z.literal('save-food-information'),
    revision: z.number().int().min(0).max(2_147_483_646),
    draft: draftSchema,
  }),
  z.object({
    operation: z.literal('approve-food-information'),
    revision: z.number().int().positive().max(2_147_483_646),
    confirmed: z.literal('on', {
      error:
        'Confirm that you checked the ingredient and cross-contact records.',
    }),
  }),
]);

export const foodProductKey = z
  .string()
  .max(80)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);

export function isFoodInformationChange(operation: string | null) {
  return (
    operation === 'save-food-information' ||
    operation === 'approve-food-information'
  );
}

function parseDraft(fields: URLSearchParams) {
  const allergens: AllergenDeclaration[] = [];
  for (const kind of Object.keys(
    allergenKinds,
  ) as (keyof typeof allergenKinds)[]) {
    for (const allergen of regulatedAllergensKeys()) {
      if (fields.get(`${kind}-${allergen}`) !== 'on') continue;
      allergens.push({
        kind,
        allergen,
        details: Object.hasOwn(specificAllergens, allergen)
          ? (fields.get(`details-${kind}-${allergen}`) ?? '')
          : '',
      });
    }
  }
  return {
    ingredients: fields.get('ingredients'),
    source: fields.get('source'),
    allergens,
  };
}

function foodBlocker(draft: z.infer<typeof draftSchema>) {
  if (!draft.ingredients || !draft.source)
    return 'Enter ingredients and a reference to their verified source before approving.';
  for (const item of draft.allergens) {
    if (Object.hasOwn(specificAllergens, item.allergen) && !item.details) {
      return `Name the specific ${item.allergen === 'tree-nuts' ? 'tree nuts' : 'cereals'} in each selected declaration before approving.`;
    }
  }
  for (const allergen of ['gluten-cereals', 'tree-nuts'] as const) {
    const contains = draft.allergens.find(
      (item) => item.allergen === allergen && item.kind === 'contains',
    );
    const precautionary = draft.allergens.find(
      (item) => item.allergen === allergen && item.kind === 'may-contain',
    );
    if (contains && precautionary) {
      const names = (details: string) =>
        details
          .toLowerCase()
          .split(',')
          .map((name) => name.trim());
      if (
        names(contains.details).some((name) =>
          names(precautionary.details).includes(name),
        )
      ) {
        return `A specific ${allergen === 'tree-nuts' ? 'tree nut' : 'cereal'} cannot be listed in both declarations.`;
      }
    }
  }
}

function failure(status: 400 | 403 | 404 | 409, message: string) {
  return { ok: false, status, message } as const;
}

export async function changeFoodInformation(
  fields: URLSearchParams,
  actorId: string,
) {
  const slug = foodProductKey.safeParse(fields.get('slug'));
  if (!slug.success) return failure(400, 'Choose a valid product.');
  const revision = fields.get('revision');
  const parsed = commandSchema.safeParse({
    operation: fields.get('operation'),
    revision: revision && /^\d+$/.test(revision) ? Number(revision) : undefined,
    draft: parseDraft(fields),
    confirmed: fields.get('confirmed'),
  });
  if (!parsed.success)
    return failure(
      400,
      parsed.error.issues[0]?.message ??
        'Check the food information and try again.',
    );
  const change = parsed.data;
  const productSlug = slug.data;
  const success = {
    ok: true,
    location: `/admin/catalogue/products/${productSlug}/food/`,
  } as const;

  return getDatabase().transaction(async (tx) => {
    const [product] = await tx
      .select({ archived: products.archived })
      .from(products)
      .where(eq(products.slug, productSlug))
      .for('update');
    if (!product) return failure(404, 'This product could not be found.');
    if (product.archived)
      return failure(
        409,
        'Restore this product before editing food information.',
      );

    const [before] = await tx
      .select()
      .from(foodInformation)
      .where(eq(foodInformation.productSlug, productSlug));
    if (change.revision !== (before?.revision ?? 0)) {
      return failure(
        409,
        'Food information has changed. Reload to review the latest version.',
      );
    }

    let after: typeof foodInformation.$inferSelect;
    if (change.operation === 'approve-food-information') {
      if (!before)
        return failure(409, 'Save food information before approving.');
      const stored = draftSchema.safeParse(before);
      if (!stored.success)
        return failure(
          409,
          'The stored declaration is invalid. Review it before approving.',
        );
      const blocker = foodBlocker(stored.data);
      if (blocker) return failure(409, blocker);
      if (before.approvedAt && before.approvedBy) return success;
      [after] = await tx
        .update(foodInformation)
        .set({ approvedBy: actorId, approvedAt: new Date() })
        .where(eq(foodInformation.productSlug, productSlug))
        .returning();
    } else {
      const draft = change.draft;
      if (
        before?.ingredients === draft.ingredients &&
        before.source === draft.source &&
        JSON.stringify(declarations.safeParse(before.allergens).data) ===
          JSON.stringify(draft.allergens)
      )
        return success;
      const values = {
        ...draft,
        revision: change.revision + 1,
        approvedBy: null,
        approvedAt: null,
      };
      [after] = await tx
        .insert(foodInformation)
        .values({ productSlug, ...values })
        .onConflictDoUpdate({
          target: foodInformation.productSlug,
          set: values,
        })
        .returning();
    }
    await tx.insert(catalogueAudit).values({
      operation: change.operation,
      entityId: productSlug,
      actorId,
      before: before ?? null,
      after,
    });
    return success;
  });
}

export async function readAdminFoodInformation(slug: string) {
  const [row] = await getDatabase()
    .select()
    .from(foodInformation)
    .where(eq(foodInformation.productSlug, slug));
  if (!row) return null;
  const parsed = declarations.safeParse(row.allergens);
  return {
    ...row,
    allergens: parsed.success ? parsed.data : [],
    approvalValid: approvedDeclaration(row) !== null,
  };
}

function approvedDeclaration(row: typeof foodInformation.$inferSelect) {
  if (!row.approvedAt || !row.approvedBy) return null;
  const parsed = draftSchema.safeParse(row);
  if (!parsed.success || foodBlocker(parsed.data)) return null;
  return {
    ingredients: parsed.data.ingredients,
    allergens: parsed.data.allergens,
  };
}

export async function readPublishedFoodInformation(slug: string) {
  const [result] = await getDatabase()
    .select({ food: foodInformation })
    .from(foodInformation)
    .innerJoin(products, eq(products.slug, foodInformation.productSlug))
    .where(
      and(eq(foodInformation.productSlug, slug), eq(products.published, true)),
    );
  return result ? approvedDeclaration(result.food) : null;
}

export async function hasApprovedFoodInformation(
  slugs: readonly string[],
  target: 'publication' | 'purchase',
) {
  const unique = [...new Set(slugs)];
  if (!unique.length) return false;
  const results = await getDatabase()
    .select({ food: foodInformation })
    .from(foodInformation)
    .innerJoin(products, eq(products.slug, foodInformation.productSlug))
    .where(
      and(
        inArray(foodInformation.productSlug, unique),
        eq(products.archived, false),
        target === 'purchase' ? eq(products.published, true) : undefined,
      ),
    );
  return (
    results.length === unique.length &&
    results.every(({ food }) => approvedDeclaration(food) !== null)
  );
}
