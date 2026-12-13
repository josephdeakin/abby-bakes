import { randomBytes, randomUUID } from 'node:crypto';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { eq, inArray } from 'drizzle-orm';
import { provisionAdmin } from '../src/modules/identity/provision.server';
import {
  identity_rate_limits,
  identity_users,
} from '../src/modules/identity/schema';
import { connectTestDatabase } from './test-database';

const widths = [320, 375, 390, 768, 1024, 1440];
const signIn = '/admin/sign-in/';

async function verifyLayout(page: Page, width: number) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    width,
  );
  for (const control of await page
    .locator(
      'button, input, .admin-return, .astryx-side-nav-item, .admin-shell main a',
    )
    .filter({ visible: true })
    .all()) {
    const bounds = await control.boundingBox();
    expect(bounds?.height).toBeGreaterThanOrEqual(44);
  }
  const accessibility = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(
    accessibility.violations.map(({ id, nodes }) => ({
      id,
      targets: nodes.map(({ target }) => target),
    })),
  ).toEqual([]);
}

test('administrator sign-in layout and keyboard workflow from 320px through desktop', async ({
  page,
}, info) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    const expectedResponse =
      message.location().url.endsWith(signIn) &&
      /^Failed to load resource: the server responded with a status of 401\b/.test(
        message.text(),
      );
    if (message.type() === 'error' && !expectedResponse)
      errors.push(message.text());
  });

  const db = await connectTestDatabase();
  const email = `admin-${randomUUID()}@example.test`;
  const password = randomBytes(24).toString('hex');
  try {
    expect(await provisionAdmin(db, email, password)).toBe(true);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/admin/');
    await expect(page).toHaveURL(/\/admin\/sign-in\/$/);
    const heading = page.getByRole('heading', {
      name: 'Administrator sign-in',
    });
    await expect(heading).toBeVisible();

    for (const width of widths) {
      await page.setViewportSize({ width, height: 820 });
      await verifyLayout(page, width);
      await page.screenshot({
        path: info.outputPath(`sign-in-${width}.png`),
        fullPage: true,
      });
    }

    await page.setViewportSize({ width: 390, height: 844 });
    await page.keyboard.press('Tab');
    const emailField = page.getByLabel('Email address');
    const passwordField = page.getByLabel('Password');
    await expect(emailField).toBeFocused();
    await expect(page.locator('.admin-field:focus-within')).toHaveCSS(
      'outline-style',
      'solid',
    );
    await emailField.fill(email);
    await page.keyboard.press('Tab');
    await expect(passwordField).toBeFocused();
    await passwordField.fill('incorrect password');
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Sign in' })).toBeFocused();
    const rejected = page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === signIn,
    );
    await page.keyboard.press('Enter');
    expect((await rejected).status()).toBe(401);
    const feedback = page.getByRole('region', { name: 'Sign-in feedback' });
    await expect(feedback).toContainText(
      'Check your email address and password',
    );
    await expect(feedback).toBeFocused();
    await expect(feedback).toHaveAccessibleDescription(
      'Check your email address and password, then try again.',
    );
    await verifyLayout(page, 390);
    await page.screenshot({
      path: info.outputPath('sign-in-error-390.png'),
      fullPage: true,
    });

    let releaseSignIn = () => {};
    const intercepted = new Promise<void>((resolve) => {
      releaseSignIn = resolve;
    });
    await page.route('**/admin/sign-in/', async (route) => {
      if (route.request().method() === 'POST') await intercepted;
      await route.continue();
    });
    await emailField.fill(email);
    await passwordField.fill(password);
    await passwordField.press('Enter', { noWaitAfter: true });
    try {
      await expect(
        page.getByRole('button', { name: 'Signing in…' }),
      ).toHaveAttribute('aria-busy', 'true');
      await page.screenshot({
        path: info.outputPath('sign-in-loading-390.png'),
        fullPage: true,
      });
    } finally {
      releaseSignIn();
    }

    await expect(page).toHaveURL(/\/admin\/$/);
    const homeHeading = page.getByRole('heading', {
      name: 'Admin home',
      level: 1,
    });
    await expect(homeHeading).toBeVisible();

    for (const width of widths) {
      await page.setViewportSize({ width, height: 820 });
      const toggle = page.getByRole('button', { name: 'Open navigation' });
      if (width < 768) {
        await expect(toggle).toBeVisible();
      } else {
        await expect(
          page.getByRole('navigation', { name: 'Admin navigation' }),
        ).toBeVisible();
        await expect(toggle).toHaveCount(0);
      }
      await verifyLayout(page, width);
      await page.screenshot({
        path: info.outputPath(`home-${width}.png`),
        fullPage: true,
      });
      if (width >= 768) continue;

      await toggle.press('Enter');
      const drawer = page.getByRole('dialog', { name: 'Navigation' });
      await expect(drawer).toBeVisible();
      await expect(drawer.getByRole('link', { name: 'Home' })).toHaveAttribute(
        'aria-current',
        'page',
      );
      await expect(drawer.getByRole('link')).toHaveCount(7);
      await expect(
        drawer.getByRole('link', { name: 'Orders' }),
      ).toHaveAttribute('href', '/admin/orders/');
      const panel = page.locator('.astryx-mobile-nav-drawer');
      const bounds = await panel.boundingBox();
      expect(bounds?.width).toBeLessThanOrEqual(width);
      expect(bounds?.x).toBeGreaterThanOrEqual(0);
      await verifyLayout(page, width);
      await page.screenshot({
        path: info.outputPath(`navigation-${width}.png`),
        fullPage: true,
      });
      await page.keyboard.press('Escape');
      await expect(drawer).toBeHidden();
      await expect(toggle).toBeFocused();
    }

    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload();
    const toggle = page.getByRole('button', { name: 'Open navigation' });
    await expect(toggle).toBeVisible();
    await page.keyboard.press('Tab');
    const skip = page.getByRole('link', { name: 'Skip to content' });
    await expect(skip).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('main')).toBeFocused();

    await toggle.press('Enter');
    const drawer = page.getByRole('dialog', { name: 'Navigation' });
    await expect(drawer).toBeVisible();
    await page.keyboard.press('Tab');
    await expect(
      drawer.getByRole('button', { name: 'Close navigation' }),
    ).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(drawer.getByRole('link', { name: 'Home' })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(drawer.getByRole('link', { name: 'Catalogue' })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(drawer.getByRole('link', { name: 'Orders' })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(
      drawer.getByRole('link', { name: 'Production' }),
    ).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(
      drawer.getByRole('link', { name: 'Fulfilment' }),
    ).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(
      drawer.getByRole('link', { name: 'Business settings' }),
    ).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(drawer.getByRole('link', { name: 'Account' })).toBeFocused();
    await page.keyboard.press('Enter');

    await expect(page).toHaveURL(/\/admin\/account\/$/);
    await expect(
      page.getByRole('heading', { name: 'Administrator account', level: 1 }),
    ).toBeVisible();
    await expect(page.getByText(email, { exact: true })).toBeVisible();
    for (const width of widths) {
      await page.setViewportSize({ width, height: 820 });
      if (width >= 768) {
        const nav = page.getByRole('navigation', { name: 'Admin navigation' });
        await expect(
          nav.getByRole('link', { name: 'Account' }),
        ).toHaveAttribute('aria-current', 'page');
        await expect(nav.getByRole('link')).toHaveCount(7);
      }
      await verifyLayout(page, width);
      await page.screenshot({
        path: info.outputPath(`account-${width}.png`),
        fullPage: true,
      });
    }
    await page
      .getByRole('navigation', { name: 'Admin navigation' })
      .getByRole('link', { name: 'Home' })
      .press('Enter');
    await expect(homeHeading).toBeVisible();

    await page.setViewportSize({ width: 390, height: 844 });
    const session = (await page.context().cookies()).find(
      ({ name }) => name === 'abby-admin.session_token',
    );
    if (!session)
      throw new Error('The signed-in browser has no session cookie');
    await Promise.all([
      page.waitForURL(/\/admin\/sign-in\/$/),
      page.getByRole('button', { name: 'Sign out' }).click(),
    ]);
    const replay = await page.request.get('/admin/', {
      headers: { cookie: `${session.name}=${session.value}` },
      maxRedirects: 0,
    });
    expect(replay.status()).toBe(303);
    await expect(heading).toBeVisible();
    await page.goto('/admin/');
    await expect(page).toHaveURL(/\/admin\/sign-in\/$/);
    expect(errors).toEqual([]);
  } finally {
    try {
      await db.delete(identity_users).where(eq(identity_users.email, email));
      // This browser always connects to the test server over IPv4 loopback.
      await db
        .delete(identity_rate_limits)
        .where(
          inArray(identity_rate_limits.key, [
            '127.0.0.1|/sign-in/email',
            '127.0.0.1|/sign-out',
          ]),
        );
    } finally {
      await db.$client.end();
    }
  }
});

test('direct requests cannot register or sign out without authorisation', async ({
  request,
  baseURL,
}) => {
  const headers = { origin: baseURL ?? '' };
  for (const route of [
    '/admin/',
    '/admin/account/',
    '/admin/account',
    '/admin/%61ccount/',
  ]) {
    const protectedRoute = await request.get(route, { maxRedirects: 0 });
    expect(protectedRoute.status(), route).toBe(303);
    expect(protectedRoute.headers()['location']).toBe('/admin/sign-in/');
    expect(protectedRoute.headers()['cache-control']).toBe('no-store');
  }
  expect((await request.get('/admin/sign-out/')).status()).toBe(405);
  expect((await request.post('/admin/sign-out/', { headers })).status()).toBe(
    401,
  );
  expect(
    (
      await request.post(signIn, {
        form: { email: 'test@example.test', password: 'invalid' },
      })
    ).status(),
  ).toBe(403);
  expect(
    (
      await request.post('/admin/auth/sign-up/email/', { headers, data: {} })
    ).status(),
  ).toBe(404);
});
