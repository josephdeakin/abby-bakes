import process from 'node:process';

import { defineConfig } from '@playwright/test';

const port = process.env.STOREFRONT_TEST_PORT || '4321';
const baseURL = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: 'tests',
  testMatch: '**/*.spec.ts',
  use: {
    baseURL,
    trace: 'retain-on-failure',
    channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
  },
  webServer: {
    command: `npm run dev -- --ignore-lock --host 127.0.0.1 --port ${port}`,
    env: { ASTRO_TELEMETRY_DISABLED: '1' },
    url: baseURL,
    reuseExistingServer: !process.env.CI,
  },
});
