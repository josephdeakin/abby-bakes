import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { readDatabaseUrl } from './env.server.ts';

export function connectDatabase(connectionString = readDatabaseUrl()) {
  const pool = new Pool({ connectionString, connectionTimeoutMillis: 5_000 });
  pool.on('error', (error) => {
    console.error('Idle PostgreSQL connection failed', error.name);
  });
  return drizzle({ client: pool });
}

let database: ReturnType<typeof connectDatabase> | undefined;

export function getDatabase() {
  return (database ??= connectDatabase());
}
