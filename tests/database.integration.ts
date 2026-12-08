import { sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { expect, test } from 'vitest';
import { connectDatabase } from '../src/infrastructure/db/connection.server';
import { readDatabaseUrl } from '../src/infrastructure/db/env.server';

test('connects to the isolated database and records migrations once', async () => {
  const db = connectDatabase(readDatabaseUrl('TEST_DATABASE_URL'));
  try {
    const identity = await db.execute<{ database: string; role: string }>(
      sql`select current_database() as database, current_user as role`,
    );
    expect(identity.rows).toEqual([
      { database: 'abby_bakes_test', role: 'abby_bakes_test' },
    ]);

    const options = { migrationsFolder: './drizzle' };
    const journal = sql`select id, hash from drizzle.__drizzle_migrations order by id`;
    await migrate(db, options);
    const applied = await db.execute(journal);
    expect(applied.rows.length).toBeGreaterThan(0);

    await migrate(db, options);
    const repeated = await db.execute(journal);
    expect(repeated.rows).toEqual(applied.rows);
  } finally {
    await db.$client.end();
  }
});
