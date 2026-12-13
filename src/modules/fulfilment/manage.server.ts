import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { readUrlEncodedForm } from '../../infrastructure/http/form.server.ts';
import {
  getDatabase,
  type DatabaseTransaction,
} from '../../infrastructure/db/connection.server.ts';
import { readAdminMutationSession } from '../identity/server.ts';
import { fulfilmentAudit, fulfilmentMethods } from './schema.ts';
import {
  fulfilmentIds,
  outwardCodeFromPostcode,
  type FulfilmentMethod,
  postcodeSchema,
} from './shared.ts';

const amount = z
  .string()
  .trim()
  .regex(/^\d{1,8}(?:\.\d{1,2})?$/, 'Enter a GBP amount, such as 12.50.')
  .transform((input) => {
    const [whole, fraction = ''] = input.split('.');
    return Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  })
  .pipe(z.number().int().min(0).max(2_147_483_647));

const outwardCode = z.string().regex(/^(GIR0AA|[A-Z]{1,2}\d[A-Z\d]?)$/);

const optionInput = z.object({
  revision: z
    .string()
    .regex(/^\d+$/)
    .transform(Number)
    .pipe(z.number().int().positive()),
  name: z.string().trim().min(1, 'Enter a method name.').max(80),
  enabled: z
    .literal('on')
    .optional()
    .transform((value) => value === 'on'),
  fee: amount,
  minimum: amount,
  postcodes: z
    .string()
    .trim()
    .max(500)
    .transform((value) =>
      value
        .split(/[\s,]+/)
        .map((code) => code.toUpperCase())
        .filter(Boolean),
    )
    .pipe(z.array(outwardCode).max(30))
    .refine(
      (codes) => new Set(codes).size === codes.length,
      'Enter each outward code once.',
    ),
});

function pounds(pence: number) {
  return (pence / 100).toFixed(2);
}

function parseForm(fields: URLSearchParams) {
  const parsed = z
    .object(
      Object.fromEntries(
        fulfilmentIds.map((id) => [id, optionInput]),
      ) as Record<(typeof fulfilmentIds)[number], typeof optionInput>,
    )
    .safeParse(
      Object.fromEntries(
        fulfilmentIds.map((id) => [
          id,
          {
            revision: fields.get(`revision.${id}`),
            name: fields.get(`name.${id}`),
            enabled: fields.get(`enabled.${id}`) ?? undefined,
            fee: fields.get(`fee.${id}`),
            minimum: fields.get(`minimum.${id}`),
            postcodes: fields.get(`postcodes.${id}`),
          },
        ]),
      ),
    );
  return parsed;
}

export async function readFulfilmentOptions() {
  const rows = await getDatabase().select().from(fulfilmentMethods);
  const byId = new Map(rows.map((row) => [row.id, row]));
  return fulfilmentIds.map((id) => {
    const row = byId.get(id);
    if (!row) throw new Error(`Missing fulfilment configuration: ${id}`);
    return {
      id,
      name: row.name,
      enabled: row.enabled,
      feePence: row.feePence,
      minimumSubtotalPence: row.minimumSubtotalPence,
      eligibleOutwardCodes: row.eligibleOutwardCodes,
      revision: row.revision,
    } satisfies FulfilmentMethod;
  });
}

export async function revalidateFulfilmentInTransaction(
  tx: DatabaseTransaction,
  id: string,
  subtotalPence: number,
  outwardCode?: string,
): Promise<FulfilmentResolution> {
  const parsedId = fulfilmentIds.find((value) => value === id);
  if (!parsedId)
    return {
      ok: false,
      code: 'unknown',
      message: 'Choose an available fulfilment method.',
      status: 400,
    };
  const [row] = await tx
    .select()
    .from(fulfilmentMethods)
    .where(eq(fulfilmentMethods.id, parsedId))
    .for('update');
  if (!row)
    return {
      ok: false,
      code: 'unknown',
      message: 'Choose an available fulfilment method.',
      status: 400,
    };
  const method: FulfilmentMethod = {
    id: parsedId,
    name: row.name,
    enabled: row.enabled,
    feePence: row.feePence,
    minimumSubtotalPence: row.minimumSubtotalPence,
    eligibleOutwardCodes: row.eligibleOutwardCodes,
    revision: row.revision,
  };
  if (parsedId !== 'collection' && !outwardCode)
    return {
      ok: false,
      code: 'postcode',
      message: 'Enter a valid UK postcode for this method.',
      status: 400,
    };
  return checkOutwardCode(method, subtotalPence, outwardCode ?? '');
}

export type FulfilmentResolution =
  | {
      ok: true;
      method: FulfilmentMethod;
      outwardCode?: string;
    }
  | {
      ok: false;
      code: 'unknown' | 'disabled' | 'minimum' | 'postcode' | 'ineligible';
      message: string;
      status: 400 | 409 | 422;
    };

export async function resolveFulfilment(
  id: string,
  subtotalPence: number,
  postcode?: string,
): Promise<FulfilmentResolution> {
  const method = (await readFulfilmentOptions()).find((item) => item.id === id);
  if (!method)
    return {
      ok: false,
      code: 'unknown',
      message: 'Choose an available fulfilment method.',
      status: 400,
    };
  if (!method.enabled)
    return {
      ok: false,
      code: 'disabled',
      message: 'That fulfilment method is not currently available.',
      status: 409,
    };
  if (subtotalPence < method.minimumSubtotalPence)
    return {
      ok: false,
      code: 'minimum',
      message: `This method requires a basket subtotal of at least £${pounds(method.minimumSubtotalPence)}.`,
      status: 422,
    };

  if (id === 'collection') return { ok: true, method };
  const parsedPostcode = postcodeSchema.safeParse(postcode);
  if (!parsedPostcode.success)
    return {
      ok: false,
      code: 'postcode',
      message: 'Enter a valid UK postcode for this method.',
      status: 400,
    };
  const outwardCode = outwardCodeFromPostcode(parsedPostcode.data);
  if (!outwardCode)
    return {
      ok: false,
      code: 'postcode',
      message: 'Enter a valid UK postcode for this method.',
      status: 400,
    };
  return checkOutwardCode(
    method,
    subtotalPence,
    outwardCode,
    parsedPostcode.data,
  );
}

function checkOutwardCode(
  method: FulfilmentMethod,
  subtotalPence: number,
  outwardCode: string,
  postcodeLabel = outwardCode,
): FulfilmentResolution {
  if (!method.enabled)
    return {
      ok: false,
      code: 'disabled',
      message: 'That fulfilment method is not currently available.',
      status: 409,
    };
  if (subtotalPence < method.minimumSubtotalPence)
    return {
      ok: false,
      code: 'minimum',
      message: `This method requires a basket subtotal of at least £${pounds(method.minimumSubtotalPence)}.`,
      status: 422,
    };
  if (
    method.eligibleOutwardCodes.length > 0 &&
    !method.eligibleOutwardCodes.includes(outwardCode)
  )
    return {
      ok: false,
      code: 'ineligible',
      message: `This method is not available for ${postcodeLabel}.`,
      status: 409,
    };
  return { ok: true, method, outwardCode };
}

export async function revalidateFulfilment(
  id: string,
  subtotalPence: number,
  outwardCode?: string,
): Promise<FulfilmentResolution> {
  const method = (await readFulfilmentOptions()).find((item) => item.id === id);
  if (!method)
    return {
      ok: false,
      code: 'unknown',
      message: 'Choose an available fulfilment method.',
      status: 400,
    };
  if (id === 'collection') {
    if (!method.enabled)
      return {
        ok: false,
        code: 'disabled',
        message: 'That fulfilment method is not currently available.',
        status: 409,
      };
    if (subtotalPence < method.minimumSubtotalPence)
      return {
        ok: false,
        code: 'minimum',
        message: `This method requires a basket subtotal of at least £${pounds(method.minimumSubtotalPence)}.`,
        status: 422,
      };
    return { ok: true, method };
  }
  if (!outwardCode)
    return {
      ok: false,
      code: 'postcode',
      message: 'Enter a valid UK postcode for this method.',
      status: 400,
    };
  return checkOutwardCode(method, subtotalPence, outwardCode);
}

export async function changeFulfilmentOptions(request: Request) {
  const session = await readAdminMutationSession(request);
  if (!session)
    return {
      ok: false as const,
      status: 403 as const,
      message: 'An authorised administrator session is required.',
    };
  const form = await readUrlEncodedForm(request);
  if (!form.ok)
    return {
      ok: false as const,
      status: form.status as 400 | 415,
      message: form.message,
    };
  const parsed = parseForm(form.fields);
  if (!parsed.success)
    return {
      ok: false as const,
      status: 400 as const,
      message:
        parsed.error.issues[0]?.message ??
        'Review the fulfilment settings and try again.',
    };

  const result = await getDatabase().transaction(async (tx) => {
    const locked = [];
    for (const id of fulfilmentIds) {
      const [before] = await tx
        .select()
        .from(fulfilmentMethods)
        .where(eq(fulfilmentMethods.id, id))
        .for('update');
      if (!before)
        return {
          ok: false as const,
          status: 503 as const,
          message:
            'Fulfilment settings are incomplete. Contact an administrator.',
        };
      if (before.revision !== parsed.data[id].revision)
        return {
          ok: false as const,
          status: 409 as const,
          message: 'Fulfilment settings changed. Reload before saving again.',
        };
      locked.push({ id, before, input: parsed.data[id] });
    }

    for (const { id, before, input } of locked) {
      const changed =
        before.name !== input.name ||
        before.enabled !== input.enabled ||
        before.feePence !== input.fee ||
        before.minimumSubtotalPence !== input.minimum ||
        before.eligibleOutwardCodes.length !== input.postcodes.length ||
        before.eligibleOutwardCodes.some(
          (code, index) => code !== input.postcodes[index],
        );
      if (!changed) continue;
      const afterValues = {
        name: input.name,
        enabled: input.enabled,
        feePence: input.fee,
        minimumSubtotalPence: input.minimum,
        eligibleOutwardCodes: input.postcodes,
        revision: before.revision + 1,
      };
      const [after] = await tx
        .update(fulfilmentMethods)
        .set(afterValues)
        .where(eq(fulfilmentMethods.id, id))
        .returning();
      await tx.insert(fulfilmentAudit).values({
        actorId: session.user.id,
        methodId: id,
        before,
        after,
      });
    }
    return { ok: true as const, location: '/admin/fulfilment/' };
  });
  return result;
}
