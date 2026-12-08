import { afterEach, expect, test, vi } from 'vitest';
import { readDatabaseUrl } from '../src/infrastructure/db/env.server';

afterEach(() => vi.unstubAllEnvs());

test.each([
  undefined,
  'https://localhost/abby_bakes',
  'postgresql://localhost/',
  'postgresql:local',
])('rejects an invalid database URL (%s)', (value) => {
  vi.stubEnv('DATABASE_URL', value);
  expect(() => readDatabaseUrl()).toThrow(
    'Set DATABASE_URL to a PostgreSQL URL',
  );
});

test('requires a separate test URL even when the application URL is set', () => {
  vi.stubEnv('DATABASE_URL', 'postgresql://localhost/abby_bakes');
  vi.stubEnv('TEST_DATABASE_URL', undefined);
  expect(readDatabaseUrl()).toBe('postgresql://localhost/abby_bakes');
  expect(() => readDatabaseUrl('TEST_DATABASE_URL')).toThrow(
    'Set TEST_DATABASE_URL',
  );
});
