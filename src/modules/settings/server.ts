import { eq } from 'drizzle-orm';
import { z } from 'zod';
import {
  getDatabase,
  type DatabaseTransaction,
} from '../../infrastructure/db/connection.server.ts';
import { readAdminMutationSession } from '../identity/server.ts';
import { businessSettings } from './schema.ts';
import { defaultBusinessSettings } from './shared.ts';

export const businessSettingsInputSchema = z.object({
  contactEmail: z
    .union([z.literal(''), z.email().max(254)])
    .transform((s) => s || null),
  contactPhone: z
    .union([
      z.literal(''),
      z
        .string()
        .trim()
        .min(7)
        .max(40)
        .regex(/^[+0-9().\-\s]+$/),
    ])
    .transform((s) => s || null),
  contactAddress: z
    .string()
    .trim()
    .max(300)
    .regex(/^[^\u0000-\u001F\u007F]*$/)
    .transform((s) => s || null),
  storefrontAvailable: z.boolean(),
});

export async function readBusinessSettings() {
  const [row] = await getDatabase()
    .select()
    .from(businessSettings)
    .where(eq(businessSettings.id, 'storefront'));
  return row ?? defaultBusinessSettings;
}

export async function storefrontAvailableInTransaction(
  tx: DatabaseTransaction,
) {
  const [settings] = await tx
    .select({ storefrontAvailable: businessSettings.storefrontAvailable })
    .from(businessSettings)
    .where(eq(businessSettings.id, 'storefront'));
  return settings?.storefrontAvailable ?? true;
}

export async function updateBusinessSettings(request: Request, input: unknown) {
  const session = await readAdminMutationSession(request);
  if (!session) return { ok: false as const, code: 'unauthorised' as const };
  const parsed = businessSettingsInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const, code: 'invalid' as const };
  const [row] = await getDatabase()
    .insert(businessSettings)
    .values({
      id: 'storefront',
      ...parsed.data,
      updatedBy: session.user.id,
    })
    .onConflictDoUpdate({
      target: businessSettings.id,
      set: {
        ...parsed.data,
        updatedBy: session.user.id,
        updatedAt: new Date(),
      },
    })
    .returning();
  return { ok: true as const, settings: row };
}
