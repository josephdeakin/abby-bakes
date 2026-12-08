import { z } from 'zod';

const postgresUrl = z.url({ protocol: /^postgres(?:ql)?$/ }).refine((value) => {
  const url = new URL(value);
  return url.hostname !== '' && url.pathname.length > 1;
});

export function readDatabaseUrl(
  name: 'DATABASE_URL' | 'TEST_DATABASE_URL' = 'DATABASE_URL',
) {
  const result = postgresUrl.safeParse(process.env[name]);
  if (!result.success) {
    throw new Error(
      `Set ${name} to a PostgreSQL URL with a host and database name.`,
    );
  }
  return result.data;
}
