import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { seedDemoCatalogue } from '../src/modules/catalogue/seed.server';
import { connectTestDatabase } from './test-database';

export default async function prepareCatalogue() {
  const db = await connectTestDatabase();
  try {
    await migrate(db, { migrationsFolder: './drizzle' });
    await seedDemoCatalogue(db);
  } finally {
    await db.$client.end();
  }
}
