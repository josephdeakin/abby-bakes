import { randomBytes } from 'node:crypto';
import process from 'node:process';

import { defineConfig } from '@playwright/test';
import { readDatabaseUrl } from './src/infrastructure/db/env.server';

const port = process.env.STOREFRONT_TEST_PORT || '4321';
const baseURL = `http://127.0.0.1:${port}`;

export default defineConfig({
  globalSetup: './tests/prepare-catalogue.ts',
  testDir: 'tests',
  testMatch: '**/*.spec.ts',
  projects: [
    {
      name: 'storefront',
      testIgnore: '**/admin*.spec.ts',
    },
    // Publication temporarily changes the catalogue shared by the storefront suite.
    {
      name: 'admin',
      testMatch: '**/admin*.spec.ts',
      dependencies: ['storefront'],
      workers: 1,
    },
  ],
  use: {
    baseURL,
    trace: 'retain-on-failure',
    channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
  },
  webServer: {
    command: `npm run dev -- --ignore-lock --host 127.0.0.1 --port ${port}`,
    env: {
      ASTRO_TELEMETRY_DISABLED: '1',
      ADMIN_ORIGIN: baseURL,
      BETTER_AUTH_SECRET: randomBytes(32).toString('hex'),
      DATABASE_URL: readDatabaseUrl('TEST_DATABASE_URL'),
      PRODUCT_IMAGE_STORAGE_DIR:
        process.env.PRODUCT_IMAGE_STORAGE_DIR || 'var/product-images',
    },
    // Playwright probes the server before global setup migrates the test database.
    url: `${baseURL}/order/confirmation/`,
    reuseExistingServer: false,
  },
});
