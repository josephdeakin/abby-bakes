import { defineConfig } from 'drizzle-kit';
import { readDatabaseUrl } from './src/infrastructure/db/env.server';

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/modules/catalogue/schema.ts',
  out: './drizzle',
  dbCredentials: { url: readDatabaseUrl() },
});
