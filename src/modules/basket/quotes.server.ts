import { randomUUID } from 'node:crypto';
import { and, eq, gt, lt } from 'drizzle-orm';
import { z } from 'zod';
import {
  getDatabase,
  type DatabaseTransaction,
} from '../../infrastructure/db/connection.server.ts';
import { resolveBasketVariants } from '../catalogue/server.ts';
import { basketQuotes } from './schema.ts';
import type { QuoteFulfilment, QuoteLine } from './shared.ts';
import {
  revalidateFulfilment,
  resolveFulfilment,
} from '../fulfilment/server.ts';
import { fulfilmentIdSchema } from '../fulfilment/shared.ts';
import { readBusinessSettings } from '../settings/server.ts';

const basketInput = z
  .array(
    z.object({
      slug: z.string().min(1).max(80),
      variantId: z.string().min(1).max(80),
      quantity: z.number().int().min(1).max(20),
      // Preview data is deliberately advisory and never used as a price.
      price: z.number().int().nonnegative().optional(),
    }),
  )
  .min(1)
  .max(100)
  .superRefine((lines, context) => {
    const keys = new Set<string>();
    for (const [index, line] of lines.entries()) {
      const key = `${line.slug}:${line.variantId}`;
      if (keys.has(key)) {
        context.addIssue({
          code: 'custom',
          path: [index],
          message: 'Duplicate basket item.',
        });
      }
      keys.add(key);
    }
  });

const inputSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('quote'),
    lines: basketInput,
    fulfilment: z.object({
      methodId: fulfilmentIdSchema,
      postcode: z.string().optional(),
      expectedFeePence: z.number().int().nonnegative(),
    }),
  }),
  z.object({ action: z.literal('confirm'), quoteId: z.uuid() }),
]);

const quoteLifetimeMs = 15 * 60 * 1000;
const pendingLifetimeMs = 5 * 60 * 1000;

export async function readConfirmedQuoteInTransaction(
  tx: DatabaseTransaction,
  quoteId: string,
  now: Date,
) {
  const [quote] = await tx
    .select()
    .from(basketQuotes)
    .where(
      and(
        eq(basketQuotes.id, quoteId),
        eq(basketQuotes.status, 'confirmed'),
        gt(basketQuotes.expiresAt, now),
      ),
    )
    .for('update');
  return quote;
}

async function resolveLines(input: z.infer<typeof basketInput>) {
  const rows = await resolveBasketVariants(input);

  const resolved = new Map<string, (typeof rows)[number]>();
  for (const row of rows) resolved.set(`${row.slug}:${row.variantId}`, row);
  const invalidItems: { slug: string; variantId: string; reason: string }[] =
    [];
  const lines: QuoteLine[] = [];
  for (const item of input) {
    const row = resolved.get(`${item.slug}:${item.variantId}`);
    if (
      !row ||
      !row.published ||
      row.productArchived ||
      row.categoryArchived ||
      row.variantArchived
    ) {
      invalidItems.push({
        slug: item.slug,
        variantId: item.variantId,
        reason: 'unavailable',
      });
    } else if (row.availability !== 'available') {
      invalidItems.push({
        slug: item.slug,
        variantId: item.variantId,
        reason: 'sold-out',
      });
    } else {
      lines.push({
        slug: row.slug,
        variantId: row.variantId,
        productName: row.productName,
        variantName: row.variantName,
        quantity: item.quantity,
        unitPrice: row.price,
      });
    }
  }
  return { lines, invalidItems };
}

function lineTotal(lines: QuoteLine[]) {
  return lines.reduce((sum, line) => sum + line.quantity * line.unitPrice, 0);
}

function sameLines(left: QuoteLine[], right: QuoteLine[]) {
  return (
    left.length === right.length &&
    left.every((line, index) => {
      const other = right[index];
      return (
        line.slug === other?.slug &&
        line.variantId === other.variantId &&
        line.productName === other.productName &&
        line.variantName === other.variantName &&
        line.quantity === other.quantity &&
        line.unitPrice === other.unitPrice
      );
    })
  );
}

async function saveQuote(
  lines: QuoteLine[],
  fulfilment: QuoteFulfilment,
  status: 'pending' | 'confirmed',
) {
  const now = new Date();
  const expiresAt = new Date(
    now.getTime() +
      (status === 'pending' ? pendingLifetimeMs : quoteLifetimeMs),
  );
  const id = randomUUID();
  const db = getDatabase();
  await db.delete(basketQuotes).where(lt(basketQuotes.expiresAt, now));
  await db.insert(basketQuotes).values({
    id,
    status,
    lines,
    fulfilment,
    itemsSubtotal: lineTotal(lines),
    total: lineTotal(lines) + fulfilment.feePence,
    createdAt: now,
    expiresAt,
    confirmedAt: status === 'confirmed' ? now : null,
  });
  return {
    id,
    expiresAt: expiresAt.toISOString(),
    lines,
    fulfilment: { ...fulfilment, outwardCode: undefined },
    itemsSubtotal: lineTotal(lines),
    total: lineTotal(lines) + fulfilment.feePence,
  };
}

export async function handleBasketQuote(request: Request) {
  if (!(await readBusinessSettings()).storefrontAvailable)
    return Response.json(
      { message: 'Checkout is temporarily unavailable.' },
      { status: 409 },
    );
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json(
      { message: 'Send a valid basket quote request.' },
      { status: 400 },
    );
  }
  const parsed = inputSchema.safeParse(body);
  if (!parsed.success)
    return Response.json(
      { message: 'Supply a valid basket.' },
      { status: 400 },
    );

  try {
    if (parsed.data.action === 'quote') {
      const { lines, invalidItems } = await resolveLines(parsed.data.lines);
      if (invalidItems.length) {
        return Response.json(
          { status: 'invalid', invalidItems },
          { status: 409 },
        );
      }
      if (
        !Number.isSafeInteger(lineTotal(lines)) ||
        lineTotal(lines) > 2_147_483_647
      ) {
        return Response.json(
          {
            status: 'invalid',
            invalidItems: [{ reason: 'total-exceeds-limit' }],
          },
          { status: 422 },
        );
      }
      const fulfilmentResult = await resolveFulfilment(
        parsed.data.fulfilment.methodId,
        lineTotal(lines),
        parsed.data.fulfilment.postcode,
      );
      if (!fulfilmentResult.ok) {
        return Response.json(
          {
            status: 'fulfilment-invalid',
            code: fulfilmentResult.code,
            message: fulfilmentResult.message,
          },
          { status: fulfilmentResult.status },
        );
      }
      if (
        !Number.isSafeInteger(
          lineTotal(lines) + fulfilmentResult.method.feePence,
        ) ||
        lineTotal(lines) + fulfilmentResult.method.feePence > 2_147_483_647
      ) {
        return Response.json(
          {
            status: 'invalid',
            message: 'This basket total is above the supported limit.',
          },
          { status: 422 },
        );
      }
      const fulfilment: QuoteFulfilment = {
        methodId: fulfilmentResult.method.id,
        name: fulfilmentResult.method.name,
        feePence: fulfilmentResult.method.feePence,
        ...(fulfilmentResult.outwardCode && {
          outwardCode: fulfilmentResult.outwardCode,
        }),
      };
      const changed =
        parsed.data.lines.some(
          (item, index) =>
            item.price !== undefined && item.price !== lines[index]?.unitPrice,
        ) || parsed.data.fulfilment.expectedFeePence !== fulfilment.feePence;
      const quote = await saveQuote(
        lines,
        fulfilment,
        changed ? 'pending' : 'confirmed',
      );
      return Response.json(
        { status: changed ? 'confirmation-required' : 'quoted', quote },
        { status: changed ? 409 : 200 },
      );
    }

    const now = new Date();
    const [prior] = await getDatabase()
      .select()
      .from(basketQuotes)
      .where(
        and(
          eq(basketQuotes.id, parsed.data.quoteId),
          eq(basketQuotes.status, 'pending'),
          gt(basketQuotes.expiresAt, now),
        ),
      )
      .limit(1);
    if (!prior)
      return Response.json(
        {
          status: 'expired',
          message: 'This price review has expired. Request a new quote.',
        },
        { status: 409 },
      );

    const { lines, invalidItems } = await resolveLines(
      prior.lines.map(({ slug, variantId, quantity }) => ({
        slug,
        variantId,
        quantity,
      })),
    );
    if (invalidItems.length)
      return Response.json(
        { status: 'invalid', invalidItems },
        { status: 409 },
      );
    if (
      !Number.isSafeInteger(lineTotal(lines) + prior.fulfilment.feePence) ||
      lineTotal(lines) + prior.fulfilment.feePence > 2_147_483_647
    ) {
      return Response.json(
        {
          status: 'invalid',
          invalidItems: [{ reason: 'total-exceeds-limit' }],
        },
        { status: 422 },
      );
    }
    const currentFulfilment = await revalidateFulfilment(
      prior.fulfilment.methodId,
      lineTotal(lines),
      prior.fulfilment.outwardCode,
    );
    if (!currentFulfilment.ok) {
      return Response.json(
        {
          status: 'fulfilment-invalid',
          code: currentFulfilment.code,
          message: currentFulfilment.message,
        },
        { status: currentFulfilment.status },
      );
    }
    const nextFulfilment: QuoteFulfilment = {
      methodId: currentFulfilment.method.id,
      name: currentFulfilment.method.name,
      feePence: currentFulfilment.method.feePence,
      ...(prior.fulfilment.outwardCode && {
        outwardCode: prior.fulfilment.outwardCode,
      }),
    };
    const fulfilmentChanged =
      nextFulfilment.methodId !== prior.fulfilment.methodId ||
      nextFulfilment.name !== prior.fulfilment.name ||
      nextFulfilment.feePence !== prior.fulfilment.feePence;
    if (!sameLines(lines, prior.lines) || fulfilmentChanged) {
      const quote = await saveQuote(lines, nextFulfilment, 'pending');
      return Response.json(
        { status: 'confirmation-required', quote },
        { status: 409 },
      );
    }
    await getDatabase()
      .update(basketQuotes)
      .set({ status: 'confirmed', confirmedAt: now })
      .where(
        and(
          eq(basketQuotes.id, prior.id),
          eq(basketQuotes.status, 'pending'),
          gt(basketQuotes.expiresAt, now),
        ),
      );
    return Response.json({
      status: 'quoted',
      quote: {
        id: prior.id,
        expiresAt: prior.expiresAt.toISOString(),
        lines: prior.lines,
        fulfilment: {
          methodId: prior.fulfilment.methodId,
          name: prior.fulfilment.name,
          feePence: prior.fulfilment.feePence,
        },
        itemsSubtotal: prior.itemsSubtotal,
        total: prior.total,
      },
    });
  } catch (error) {
    console.error(
      'Unable to issue basket quote',
      error instanceof Error ? error.name : 'Unexpected error',
    );
    return Response.json(
      { message: 'Basket pricing is temporarily unavailable.' },
      { status: 503 },
    );
  }
}
