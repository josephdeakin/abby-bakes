import { randomBytes } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { expect, test, vi } from 'vitest';
import {
  catalogueAudit,
  categories,
  products,
  variants,
} from '../src/modules/catalogue/schema';
import {
  changeCatalogue,
  readCatalogue,
} from '../src/modules/catalogue/server';
import { provisionAdmin } from '../src/modules/identity/provision.server';
import { identity_users } from '../src/modules/identity/schema';
import { signInAdmin } from '../src/modules/identity/server';
import { connectTestDatabase } from './test-database';

test('catalogue changes check the session and origin and preserve publication during concurrent variant changes', async () => {
  vi.stubEnv('DATABASE_URL', process.env.TEST_DATABASE_URL);
  const origin = 'https://admin.example.test';
  vi.stubEnv('ADMIN_ORIGIN', origin);
  vi.stubEnv('BETTER_AUTH_SECRET', randomBytes(32).toString('hex'));
  const db = await connectTestDatabase();
  const id = `catalogue-test-${randomBytes(6).toString('hex')}`;
  const email = `${id}@example.test`;
  const password = randomBytes(24).toString('hex');

  function post(
    path: string,
    fields: Record<string, string>,
    cookie?: string,
    from = origin,
  ) {
    const headers = new Headers({ origin: from });
    if (cookie) headers.set('cookie', cookie);
    return new Request(new URL(path, origin), {
      method: 'POST',
      headers,
      body: new URLSearchParams(fields),
    });
  }

  try {
    await migrate(db, { migrationsFolder: './drizzle' });
    expect(await provisionAdmin(db, email, password)).toBe(true);
    const authenticated = await signInAdmin(
      post('/admin/sign-in/', { email, password }),
      '192.0.2.25',
    );
    expect(authenticated.ok).toBe(true);
    const cookie = authenticated.headers
      .getSetCookie()
      .map((value) => value.split(';')[0])
      .join('; ');
    expect(cookie).toContain('session_token=');

    const createCategory = {
      operation: 'create-category',
      id,
      name: 'Test category',
    };
    const createProduct = {
      operation: 'create-product',
      slug: id,
      categoryId: id,
      name: 'Example bake',
      description: 'Demo test fixture',
      gallery: 'fudge-brownies',
    };
    const mutate = (fields: Record<string, string>) =>
      changeCatalogue(post('/admin/catalogue/change/', fields, cookie));
    expect(
      await changeCatalogue(post('/admin/catalogue/change/', createCategory)),
    ).toMatchObject({ ok: false, status: 403 });
    expect(
      await changeCatalogue(
        post(
          '/admin/catalogue/change/',
          createCategory,
          cookie,
          'https://other.example.test',
        ),
      ),
    ).toMatchObject({ ok: false, status: 403 });
    expect(await mutate(createCategory)).toMatchObject({ ok: true });

    const categoryAndProduct = await Promise.all([
      mutate({ operation: 'archive-category', id }),
      mutate(createProduct),
    ]);
    expect(categoryAndProduct.filter(({ ok }) => ok)).toHaveLength(1);
    expect(categoryAndProduct.find(({ ok }) => !ok)).toMatchObject({
      status: 409,
    });
    if (categoryAndProduct[0].ok) {
      expect(await mutate({ operation: 'restore-category', id })).toMatchObject(
        { ok: true },
      );
      expect(await mutate(createProduct)).toMatchObject({ ok: true });
    }
    expect(
      await mutate({ operation: 'publish-product', slug: id }),
    ).toMatchObject({ ok: false, status: 409 });

    for (const variantId of ['four', 'six']) {
      expect(
        await mutate({
          operation: 'create-variant',
          slug: id,
          id: variantId,
          name: variantId,
          price: '12.05',
          availability: 'available',
        }),
      ).toMatchObject({ ok: true });
    }
    expect(
      await mutate({ operation: 'publish-product', slug: id }),
    ).toMatchObject({ ok: true });
    const archived = await Promise.all(
      ['four', 'six'].map((variantId) =>
        mutate({ operation: 'archive-variant', slug: id, id: variantId }),
      ),
    );
    expect(archived.filter(({ ok }) => ok)).toHaveLength(1);
    expect(archived.find(({ ok }) => !ok)).toMatchObject({ status: 409 });

    const { products: published } = await readCatalogue(db);
    expect(published.find(({ slug }) => slug === id)?.variants).toMatchObject([
      { price: 1205 },
    ]);
    const persisted = await db
      .select()
      .from(variants)
      .where(eq(variants.productSlug, id));
    expect(persisted).toHaveLength(2);
    expect(persisted.filter(({ archived }) => archived)).toHaveLength(1);
    const [actor] = await db
      .select({ id: identity_users.id })
      .from(identity_users)
      .where(eq(identity_users.email, email));
    const audit = await db
      .select()
      .from(catalogueAudit)
      .where(inArray(catalogueAudit.entityId, [id, `${id}/four`, `${id}/six`]));
    expect(audit.every(({ actorId }) => actor?.id === actorId)).toBe(true);
    expect(
      audit.filter(({ operation }) => operation === 'archive-variant'),
    ).toMatchObject([
      { before: { archived: false }, after: { archived: true } },
    ]);
  } finally {
    try {
      await db.delete(variants).where(eq(variants.productSlug, id));
      await db.delete(products).where(eq(products.slug, id));
      await db.delete(categories).where(eq(categories.id, id));
      await db
        .delete(catalogueAudit)
        .where(
          inArray(catalogueAudit.entityId, [id, `${id}/four`, `${id}/six`]),
        );
      await db.delete(identity_users).where(eq(identity_users.email, email));
    } finally {
      await db.$client.end();
      vi.unstubAllEnvs();
    }
  }
});
