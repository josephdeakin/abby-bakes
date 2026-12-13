import { defineConfig } from 'drizzle-kit';
import { readDatabaseUrl } from './src/infrastructure/db/env.server';

export default defineConfig({
  dialect: 'postgresql',
  schema: [
    './src/modules/catalogue/schema.ts',
    './src/modules/basket/schema.ts',
    './src/modules/fulfilment/schema.ts',
    './src/modules/orders/schema.ts',
    './src/modules/production/schema.ts',
    './src/modules/identity/schema.ts',
    './src/modules/settings/schema.ts',
    './src/modules/payments/schema.ts',
  ],
  out: './drizzle',
  dbCredentials: { url: readDatabaseUrl() },
});
