import { randomBytes, randomUUID } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { expect, test, vi } from 'vitest';
import { provisionAdmin } from '../src/modules/identity/provision.server';
import {
  identity_accounts,
  identity_rate_limits,
  identity_sessions,
  identity_users,
} from '../src/modules/identity/schema';
import {
  readAdminSession,
  signInAdmin,
  signOutAdmin,
} from '../src/modules/identity/server';
import { connectTestDatabase } from './test-database';

test('provisions private credentials, rejects unauthorised mutations and enforces expiring sessions and atomic rate limits', async () => {
  const db = await connectTestDatabase();
  const databaseUrl = process.env.TEST_DATABASE_URL;
  vi.stubEnv('DATABASE_URL', databaseUrl);
  vi.stubEnv('ADMIN_ORIGIN', 'https://admin.example.test');
  vi.stubEnv('BETTER_AUTH_SECRET', randomBytes(32).toString('hex'));

  const origin = 'https://admin.example.test';
  const email = `admin-${randomUUID()}@example.test`;
  const password = randomBytes(24).toString('hex');
  const ipOctets = randomBytes(2);
  const ip = `10.${ipOctets[0]}.${ipOctets[1]}.1`;
  const limitedIp = `10.${ipOctets[0]}.${ipOctets[1]}.2`;
  function request(
    path: string,
    requestOrigin?: string,
    cookie?: string,
    suppliedPassword = password,
  ) {
    const headers = new Headers();
    if (requestOrigin) headers.set('origin', requestOrigin);
    if (cookie) headers.set('cookie', cookie);
    return new Request(new URL(path, origin), {
      method: 'POST',
      headers,
      body: new URLSearchParams({ email, password: suppliedPassword }),
    });
  }

  try {
    await migrate(db, { migrationsFolder: './drizzle' });
    const provisioned = await Promise.all([
      provisionAdmin(db, email.toUpperCase(), password),
      provisionAdmin(db, email, password),
    ]);
    expect(provisioned.sort()).toEqual([false, true]);
    const accounts = await db
      .select({ password: identity_accounts.password })
      .from(identity_accounts)
      .innerJoin(
        identity_users,
        eq(identity_accounts.userId, identity_users.id),
      )
      .where(eq(identity_users.email, email));
    expect(accounts).toHaveLength(1);
    expect(accounts[0]?.password).toBeTruthy();
    expect(accounts[0]?.password).not.toBe(password);
    expect(await readAdminSession(new Headers())).toBeNull();
    expect(
      (await signOutAdmin(request('/admin/sign-out/', origin), ip)).status,
    ).toBe(401);
    expect((await signInAdmin(request('/admin/sign-in/'), ip)).status).toBe(
      403,
    );
    expect(
      (
        await signInAdmin(
          request('/admin/sign-in/', 'https://shop.example.test'),
          ip,
        )
      ).status,
    ).toBe(403);

    const loggedIn = await signInAdmin(request('/admin/sign-in/', origin), ip);
    expect(loggedIn.status).toBe(200);
    const setCookie = loggedIn.headers
      .getSetCookie()
      .find((value) => value.startsWith('__Secure-abby-admin.session_token='));
    expect(setCookie).toMatch(/;\s*Secure\b/i);
    expect(setCookie).toMatch(/;\s*HttpOnly\b/i);
    expect(setCookie).toMatch(/;\s*SameSite=Strict\b/i);
    expect(setCookie).toMatch(/;\s*Path=\/admin(?:;|$)/i);
    const cookie = setCookie?.split(';')[0];
    if (!cookie) throw new Error('Missing session cookie');
    const sessionHeaders = new Headers({ cookie });
    expect((await readAdminSession(sessionHeaders))?.user.email).toBe(email);
    expect(
      (
        await signOutAdmin(
          request('/admin/sign-out/', 'https://shop.example.test', cookie),
          ip,
        )
      ).status,
    ).toBe(403);
    expect((await readAdminSession(sessionHeaders))?.user.email).toBe(email);

    await db
      .update(identity_sessions)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(
        eq(
          identity_sessions.userId,
          db
            .select({ id: identity_users.id })
            .from(identity_users)
            .where(eq(identity_users.email, email)),
        ),
      );
    expect(await readAdminSession(sessionHeaders)).toBeNull();
    expect(
      (await signOutAdmin(request('/admin/sign-out/', origin, cookie), ip))
        .status,
    ).toBe(401);

    const attempts = await Promise.all(
      Array.from({ length: 7 }, () =>
        signInAdmin(
          request('/admin/sign-in/', origin, undefined, 'incorrect password'),
          limitedIp,
        ),
      ),
    );
    expect(attempts.map(({ status }) => status).sort()).toEqual([
      401, 401, 401, 401, 401, 429, 429,
    ]);
  } finally {
    try {
      await db.delete(identity_users).where(eq(identity_users.email, email));
      const buckets = await db
        .select({ key: identity_rate_limits.key })
        .from(identity_rate_limits);
      const testBuckets = buckets
        .map(({ key }) => key)
        .filter((key) => key.includes(ip) || key.includes(limitedIp));
      if (testBuckets.length)
        await db
          .delete(identity_rate_limits)
          .where(inArray(identity_rate_limits.key, testBuckets));
    } finally {
      vi.unstubAllEnvs();
      await db.$client.end();
    }
  }
});
