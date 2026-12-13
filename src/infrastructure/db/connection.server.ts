import { drizzle } from 'drizzle-orm/node-postgres';
import type { NodePgTransaction } from 'drizzle-orm/node-postgres';
import type { ExtractTablesWithRelations } from 'drizzle-orm';
import { Pool } from 'pg';
import { readDatabaseUrl } from './env.server.ts';

export function connectDatabase(connectionString = readDatabaseUrl()) {
  const pool = new Pool({ connectionString, connectionTimeoutMillis: 5_000 });
  pool.on('error', (error) => {
    console.error('Idle PostgreSQL connection failed', error.name);
  });
  return drizzle({ client: pool });
}

export type DatabaseTransaction = NodePgTransaction<
  Record<string, never>,
  ExtractTablesWithRelations<Record<string, never>>
>;

let database: ReturnType<typeof connectDatabase> | undefined;

export function getDatabase() {
  return (database ??= connectDatabase());
}
