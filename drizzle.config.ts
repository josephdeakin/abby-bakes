import { defineConfig } from 'drizzle-kit';
import { readDatabaseUrl } from './src/infrastructure/db/env.server';

export default defineConfig({
  dialect: 'postgresql',
  out: './drizzle',
  dbCredentials: { url: readDatabaseUrl() },
});
