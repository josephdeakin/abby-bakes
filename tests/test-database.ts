import { sql } from 'drizzle-orm';
import { connectDatabase } from '../src/infrastructure/db/connection.server';
import { readDatabaseUrl } from '../src/infrastructure/db/env.server';

export async function connectTestDatabase() {
  const db = connectDatabase(readDatabaseUrl('TEST_DATABASE_URL'));
  try {
    const identity = await db.execute<{ database: string; role: string }>(
      sql`select current_database() as database, current_user as role`,
    );
    const [target] = identity.rows;
    if (
      target?.database !== 'abby_bakes_test' ||
      target.role !== 'abby_bakes_test'
    ) {
      throw new Error('Use the isolated abby_bakes_test database and role.');
    }
    return db;
  } catch (error) {
    await db.$client.end();
    throw error;
  }
}
