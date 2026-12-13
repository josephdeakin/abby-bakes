import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import assert from 'node:assert/strict';

const viewports = [
  [320, 740],
  [375, 812],
  [390, 844],
  [768, 1024],
  [820, 1180],
  [1024, 768],
  [1440, 900],
  [1920, 1080],
];

for (const [width, height] of viewports) {
  test(`primary layouts at ${width}px`, async ({ page }, info) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));

    async function capture(name: string) {
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expect(
        page.getByRole('link', { name: /^Basket, \d/ }),
      ).toBeVisible();
      await page.evaluate(async () => {
        await document.fonts.ready;
        await Promise.all(
          Array.from(document.images, async (image) => {
            image.loading = 'eager';
            return image.decode().catch(() => undefined);
          }),
        );
      });
      const layout = await page.evaluate(() => ({
        viewport: document.documentElement.clientWidth,
        document: document.documentElement.scrollWidth,
        broken: Array.from(document.images)
          .filter((image) => !image.naturalWidth)
          .map((image) => image.src),
      }));
      expect(layout.broken, name).toEqual([]);
      expect(layout.document, name).toBe(layout.viewport);
      await page.screenshot({
        path: info.outputPath(`${name}.png`),
        fullPage: true,
        animations: 'disabled',
      });
    }

    await page.goto('/');
    await capture('home');
    const hero = await page.locator('.hero').boundingBox();
    const heroImage = await page.locator('.hero-image img').boundingBox();
    const shopLink = await page
      .locator('.hero')
      .getByRole('link', { name: 'Shop the bakes' })
      .boundingBox();
    assert.ok(
      hero && heroImage && shopLink,
      'The homepage hero, image and shop link must have layout boxes',
    );
    expect(hero.y + hero.height).toBeGreaterThanOrEqual(height - 1);
    expect(heroImage.y + heroImage.height).toBeLessThanOrEqual(height - 20);
    expect(shopLink.y + shopLink.height).toBeLessThan(height);
    await page.goto('/shop/');
    await capture('catalogue');
    await page.goto('/shop/chocolate-chunk-cookies/');
    await expect(
      page.getByRole('button', { name: 'Add to basket' }),
    ).toBeEnabled();
    await capture('product');
    await page.getByRole('button', { name: 'Add to basket' }).click();
    await page.getByRole('link', { name: 'Basket, 1 item' }).click();
    await expect(page.locator('.summary-total')).toBeVisible();
    await capture('basket');
    await page.getByRole('link', { name: 'Go to checkout' }).click();
    await expect(
      page.getByRole('radio', { name: 'Local delivery' }),
    ).toHaveCount(0);
    await expect(page.getByRole('radio', { name: 'UK postage' })).toHaveCount(
      0,
    );
    await page.getByRole('radio', { name: 'Local collection' }).check();
    await expect(
      page.getByLabel('Choose a sample fulfilment time'),
    ).toBeEnabled();
    await capture('checkout');
    if (width === 390) {
      const result = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
        .analyze();
      expect(
        result.violations.map(({ id, nodes }) => ({
          id,
          targets: nodes.map(({ target }) => target),
        })),
      ).toEqual([]);
    }
    await page.getByLabel('Full name').fill('Sample Buyer');
    await page.getByLabel('Email address').fill('demo@example.com');
    await page.getByRole('button', { name: 'Place sample order' }).click();
    await expect(
      page.getByRole('heading', { name: 'Sample order saved' }),
    ).toBeVisible();
    await capture('confirmation');
    expect(errors).toEqual([]);
  });
}
