import { randomBytes } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { expect, test, vi } from 'vitest';
import { demoProducts } from '../src/modules/catalogue/demo-data.server';
import {
  catalogueAudit,
  foodInformation,
  products,
  variants,
} from '../src/modules/catalogue/schema';
import { seedDemoCatalogue } from '../src/modules/catalogue/seed.server';
import {
  changeCatalogue,
  readPublishedFoodInformation,
} from '../src/modules/catalogue/server';
import { rejectLiveCheckout } from '../src/modules/checkout/server';
import { provisionAdmin } from '../src/modules/identity/provision.server';
import {
  identity_rate_limits,
  identity_users,
} from '../src/modules/identity/schema';
import { signInAdmin } from '../src/modules/identity/server';
import { connectTestDatabase } from './test-database';

test('live requests use current approval and reject stale reviews', async () => {
  const db = await connectTestDatabase();
  const origin = 'https://admin.example.test';
  vi.stubEnv('DATABASE_URL', process.env.TEST_DATABASE_URL);
  vi.stubEnv('ADMIN_ORIGIN', origin);
  vi.stubEnv('BETTER_AUTH_SECRET', randomBytes(32).toString('hex'));
  const slug = `food-test-${randomBytes(6).toString('hex')}`;
  const email = `${slug}@example.test`;
  const password = randomBytes(24).toString('hex');

  function post(
    path: string,
    body: Record<string, string> | URLSearchParams,
    cookie?: string,
  ) {
    const headers = new Headers({ origin });
    if (cookie) headers.set('cookie', cookie);
    return new Request(new URL(path, origin), {
      method: 'POST',
      headers,
      body: new URLSearchParams(body),
    });
  }

  try {
    await migrate(db, { migrationsFolder: './drizzle' });
    await seedDemoCatalogue(db);
    await db.insert(products).values({
      slug,
      name: 'Synthetic test product',
      categoryId: 'cookies',
      description: 'Fixture used for food verification testing.',
      images: demoProducts[0].images,
      published: true,
    });
    expect(await provisionAdmin(db, email, password)).toBe(true);
    const login = await signInAdmin(
      post('/admin/sign-in/', { email, password }),
      '192.0.2.26',
    );
    expect(login.status).toBe(200);
    const cookie = login.headers
      .getSetCookie()
      .map((value) => value.split(';')[0])
      .join('; ');
    const mutate = (fields: Record<string, string>) =>
      changeCatalogue(
        post('/admin/catalogue/change/', { ...fields, slug }, cookie),
      );
    const purchase = (...ids: string[]) =>
      rejectLiveCheckout(
        post(
          '/checkout/',
          new URLSearchParams(ids.map((id) => ['productSlug', id])),
        ),
      );
    const approve = (revision: string) =>
      mutate({
        operation: 'approve-food-information',
        confirmed: 'on',
        revision,
      });
    const publish = () => mutate({ operation: 'publish-live-product' });
    expect(await publish()).toMatchObject({ ok: false, status: 409 });
    expect((await purchase(slug)).status).toBe(409);

    const declaration = {
      operation: 'save-food-information',
      ingredients: 'Synthetic fixture only: wheat and milk.',
      source: 'TEST-SPEC-001',
      'contains-gluten-cereals': 'on',
      'contains-milk': 'on',
      'may-contain-tree-nuts': 'on',
      'details-may-contain-tree-nuts': 'walnuts',
    };
    expect(
      await changeCatalogue(
        post('/admin/catalogue/change/', {
          ...declaration,
          slug,
          revision: '0',
        }),
      ),
    ).toMatchObject({ status: 403 });
    expect(await mutate({ ...declaration, revision: '0' })).toMatchObject({
      ok: true,
    });
    expect(await readPublishedFoodInformation(slug)).toBeNull();
    expect(await approve('1')).toMatchObject({
      ok: false,
      status: 409,
      message: /specific cereals/,
    });
    expect(
      await mutate({
        ...declaration,
        revision: '1',
        'details-contains-gluten-cereals': 'wheat',
      }),
    ).toMatchObject({ ok: true });
    expect(
      await mutate({ operation: 'approve-food-information', revision: '2' }),
    ).toMatchObject({ ok: false, status: 400 });
    expect(await approve('1')).toMatchObject({ ok: false, status: 409 });
    expect(await approve('2')).toMatchObject({ ok: true });

    const [actor] = await db
      .select({ id: identity_users.id })
      .from(identity_users)
      .where(eq(identity_users.email, email));
    const [approved] = await db
      .select()
      .from(foodInformation)
      .where(eq(foodInformation.productSlug, slug));
    expect(approved.approvedBy).toBe(actor.id);
    expect(approved.approvedAt).toBeInstanceOf(Date);
    expect(await readPublishedFoodInformation(slug)).toEqual({
      ingredients: declaration.ingredients,
      allergens: [
        { allergen: 'gluten-cereals', kind: 'contains', details: 'wheat' },
        { allergen: 'milk', kind: 'contains', details: '' },
        { allergen: 'tree-nuts', kind: 'may-contain', details: 'walnuts' },
      ],
    });
    expect(await publish()).toMatchObject({ ok: false, status: 403 });
    expect((await purchase(slug)).status).toBe(403);
    expect((await purchase(slug, demoProducts[0].slug)).status).toBe(409);

    expect(
      await mutate({
        ...declaration,
        revision: '2',
        'details-contains-gluten-cereals': 'wheat',
      }),
    ).toMatchObject({ ok: true });
    const [unchanged] = await db
      .select()
      .from(foodInformation)
      .where(eq(foodInformation.productSlug, slug));
    expect(unchanged).toEqual(approved);

    expect(
      await mutate({
        ...declaration,
        revision: '2',
        'details-contains-gluten-cereals': 'wheat',
        source: 'TEST-SPEC-002',
      }),
    ).toMatchObject({ ok: true });
    const [edited] = await db
      .select()
      .from(foodInformation)
      .where(eq(foodInformation.productSlug, slug));
    expect(edited).toMatchObject({
      revision: 3,
      approvedBy: null,
      approvedAt: null,
    });
    expect(await readPublishedFoodInformation(slug)).toBeNull();
    expect(await publish()).toMatchObject({ ok: false, status: 409 });
    expect((await purchase(slug)).status).toBe(409);
    expect(await approve('3')).toMatchObject({ ok: true });
    expect((await purchase(slug)).status).toBe(403);
    const audit = await db
      .select()
      .from(catalogueAudit)
      .where(eq(catalogueAudit.entityId, slug))
      .orderBy(catalogueAudit.id);
    expect(
      audit.map(({ operation, actorId }) => ({ operation, actorId })),
    ).toEqual(
      [
        'save-food-information',
        'save-food-information',
        'approve-food-information',
        'save-food-information',
        'approve-food-information',
      ].map((operation) => ({ operation, actorId: actor.id })),
    );
  } finally {
    try {
      await db
        .delete(foodInformation)
        .where(eq(foodInformation.productSlug, slug));
      await db.delete(variants).where(eq(variants.productSlug, slug));
      await db.delete(products).where(eq(products.slug, slug));
      await db.delete(catalogueAudit).where(eq(catalogueAudit.entityId, slug));
      await db.delete(identity_users).where(eq(identity_users.email, email));
      await db
        .delete(identity_rate_limits)
        .where(eq(identity_rate_limits.key, '192.0.2.26|/sign-in/email'));
    } finally {
      await db.$client.end();
      vi.unstubAllEnvs();
    }
  }
});
