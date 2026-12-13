import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Both suites maintain the migration journal on the same disposable database.
    fileParallelism: false,
    include: ['tests/**/*.integration.ts'],
    testTimeout: 15_000,
  },
});
