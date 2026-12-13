import { randomBytes, randomUUID } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { expect, test, vi } from 'vitest';
import {
  fulfilmentAudit,
  fulfilmentMethods,
} from '../src/modules/fulfilment/schema';
import { changeFulfilmentOptions } from '../src/modules/fulfilment/server';
import { provisionAdmin } from '../src/modules/identity/provision.server';
import {
  identity_rate_limits,
  identity_users,
} from '../src/modules/identity/schema';
import { signInAdmin } from '../src/modules/identity/server';
import { connectTestDatabase } from './test-database';

test('fulfilment settings require an administrator origin and session, audit edits and reject stale revisions', async () => {
  vi.stubEnv('DATABASE_URL', process.env.TEST_DATABASE_URL);
  const db = await connectTestDatabase();
  const origin = 'https://admin.example.test';
  vi.stubEnv('ADMIN_ORIGIN', origin);
  vi.stubEnv('BETTER_AUTH_SECRET', randomBytes(32).toString('hex'));
  const email = `fulfilment-${randomUUID()}@example.test`;
  const password = randomBytes(24).toString('hex');
  const ip = `192.0.2.${(randomBytes(1)[0] % 200) + 1}`;
  let original: (typeof fulfilmentMethods.$inferSelect)[] = [];
  let actorId: string | undefined;

  function post(
    fields: URLSearchParams,
    cookie?: string,
    requestOrigin = origin,
  ) {
    const headers = new Headers({
      origin: requestOrigin,
      'content-type': 'application/x-www-form-urlencoded',
    });
    if (cookie) headers.set('cookie', cookie);
    return new Request(new URL('/admin/fulfilment/change/', origin), {
      method: 'POST',
      headers,
      body: fields,
    });
  }

  try {
    await migrate(db, { migrationsFolder: './drizzle' });
    original = await db.select().from(fulfilmentMethods);
    expect(original).toHaveLength(3);
    expect(
      (await changeFulfilmentOptions(post(new URLSearchParams()))).status,
    ).toBe(403);
    expect(await provisionAdmin(db, email, password)).toBe(true);
    const signedIn = await signInAdmin(
      new Request(new URL('/admin/sign-in/', origin), {
        method: 'POST',
        headers: {
          origin,
          'content-type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({ email, password }),
      }),
      ip,
    );
    expect(signedIn.status).toBe(200);
    const cookie = signedIn.headers
      .getSetCookie()
      .find((value) => value.startsWith('__Secure-abby-admin.session_token='))
      ?.split(';')[0];
    if (!cookie)
      throw new Error('Administrator session cookie was not issued.');

    const fields = new URLSearchParams();
    for (const method of original) {
      fields.set(`revision.${method.id}`, String(method.revision));
      fields.set(`name.${method.id}`, method.name);
      if (method.enabled) fields.set(`enabled.${method.id}`, 'on');
      fields.set(`fee.${method.id}`, (method.feePence / 100).toFixed(2));
      fields.set(
        `minimum.${method.id}`,
        (method.minimumSubtotalPence / 100).toFixed(2),
      );
      fields.set(
        `postcodes.${method.id}`,
        method.eligibleOutwardCodes.join(', '),
      );
    }
    fields.set('fee.local', '4.50');

    const forbidden = await changeFulfilmentOptions(
      post(fields, cookie, 'https://other.example.test'),
    );
    expect(forbidden).toMatchObject({ ok: false, status: 403 });
    const saved = await changeFulfilmentOptions(post(fields, cookie));
    expect(saved).toMatchObject({ ok: true, location: '/admin/fulfilment/' });
    const [updated] = await db
      .select()
      .from(fulfilmentMethods)
      .where(eq(fulfilmentMethods.id, 'local'));
    const priorLocal = original.find(({ id }) => id === 'local');
    expect(updated).toMatchObject({
      feePence: 450,
      revision: (priorLocal?.revision ?? 0) + 1,
    });
    const unchanged = await db
      .select()
      .from(fulfilmentMethods)
      .where(inArray(fulfilmentMethods.id, ['collection', 'postage']));
    for (const method of unchanged) {
      expect(method.revision).toBe(
        original.find(({ id }) => id === method.id)?.revision,
      );
    }

    const stale = await changeFulfilmentOptions(post(fields, cookie));
    expect(stale).toMatchObject({ ok: false, status: 409 });
    const [afterStale] = await db
      .select()
      .from(fulfilmentMethods)
      .where(eq(fulfilmentMethods.id, 'local'));
    expect(afterStale).toMatchObject({
      feePence: 450,
      revision: updated?.revision,
    });

    const [actor] = await db
      .select({ id: identity_users.id })
      .from(identity_users)
      .where(eq(identity_users.email, email));
    actorId = actor?.id;
    const audits = await db
      .select()
      .from(fulfilmentAudit)
      .where(eq(fulfilmentAudit.actorId, actor?.id ?? ''));
    expect(audits).toHaveLength(1);
    expect(audits[0]).toMatchObject({
      methodId: 'local',
      before: { feePence: priorLocal?.feePence },
      after: { feePence: 450 },
    });
  } finally {
    if (original.length) {
      await db.transaction(async (tx) => {
        for (const method of original)
          await tx
            .update(fulfilmentMethods)
            .set({
              name: method.name,
              enabled: method.enabled,
              feePence: method.feePence,
              minimumSubtotalPence: method.minimumSubtotalPence,
              eligibleOutwardCodes: method.eligibleOutwardCodes,
              revision: method.revision,
            })
            .where(eq(fulfilmentMethods.id, method.id));
      });
    }
    await db.delete(identity_users).where(eq(identity_users.email, email));
    const rateLimits = await db
      .select({ key: identity_rate_limits.key })
      .from(identity_rate_limits);
    const matchingLimits = rateLimits
      .map(({ key }) => key)
      .filter((key) => key.includes(ip));
    if (matchingLimits.length)
      await db
        .delete(identity_rate_limits)
        .where(inArray(identity_rate_limits.key, matchingLimits));
    if (actorId)
      await db
        .delete(fulfilmentAudit)
        .where(eq(fulfilmentAudit.actorId, actorId));
    await db.$client.end();
    vi.unstubAllEnvs();
  }
});
