import { randomUUID } from 'node:crypto';
import { hashPassword } from 'better-auth/crypto';
import { connectDatabase } from '../../infrastructure/db/connection.server.ts';
import { provisioningSchema } from './credentials.server.ts';
import { identity_accounts, identity_users } from './schema.ts';

class InvalidAdminInput extends Error {
  constructor() {
    super(
      'Enter a valid email address and a password of 14 to 128 characters.',
    );
  }
}

export async function provisionAdmin(
  db: ReturnType<typeof connectDatabase>,
  email: string,
  password: string,
) {
  const result = provisioningSchema.safeParse({ email, password });
  if (!result.success) throw new InvalidAdminInput();

  const id = randomUUID();
  const hash = await hashPassword(result.data.password);
  return db.transaction(async (tx) => {
    const inserted = await tx
      .insert(identity_users)
      .values({ id, email: result.data.email, name: 'Administrator' })
      .onConflictDoNothing({ target: identity_users.email })
      .returning({ id: identity_users.id });
    if (inserted.length === 0) return false;
    await tx.insert(identity_accounts).values({
      id: randomUUID(),
      accountId: id,
      providerId: 'credential',
      userId: id,
      password: hash,
      updatedAt: new Date(),
    });
    return true;
  });
}

if (import.meta.main) {
  const email = process.argv[2];
  if (!email || process.stdin.isTTY || process.argv.length !== 3) {
    console.error(
      'Pass the administrator email as the only argument and supply the password through standard input.',
    );
    process.exitCode = 1;
  } else {
    let password = '';
    process.stdin.setEncoding('utf8');
    for await (const chunk of process.stdin) password += chunk;
    let db: ReturnType<typeof connectDatabase> | undefined;
    try {
      db = connectDatabase();
      if (await provisionAdmin(db, email, password.replace(/\r?\n$/, ''))) {
        console.log('Administrator provisioned.');
      } else {
        console.error(
          'An administrator already exists for that email address.',
        );
        process.exitCode = 1;
      }
    } catch (error) {
      console.error(
        error instanceof InvalidAdminInput
          ? error.message
          : 'Administrator provisioning failed. Check the database connection and migrations.',
      );
      process.exitCode = 1;
    } finally {
      await db?.$client.end();
    }
  }
}
