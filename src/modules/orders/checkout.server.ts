import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { resolveBasketVariants } from '../catalogue/server.ts';
import { checkoutSchema } from '../checkout/shared.ts';
import { getDatabase } from '../../infrastructure/db/connection.server.ts';
import { readConfirmedQuoteInTransaction } from '../basket/server.ts';
import {
  ProductionCapacityUnavailable,
  reserveProductionCapacityInTransaction,
} from '../production/server.ts';
import {
  allocateFulfilmentSlotInTransaction,
  revalidateFulfilmentInTransaction,
} from '../fulfilment/server.ts';
import { outwardCodeFromPostcode } from '../fulfilment/shared.ts';
import type { QuoteLine } from '../basket/shared.ts';
import { commerceOrderIdempotency, commerceOrders } from './schema.ts';
import { storefrontAvailableInTransaction } from '../settings/server.ts';
import {
  confirmationTokenSchema,
  orderSnapshotSchema,
  type OrderSnapshot,
  type PublicOrder,
} from './shared.ts';

const checkoutRequestSchema = z.object({
  quoteId: z.uuid(),
  slotId: z.uuid(),
  idempotencyKey: z.uuid(),
  confirmationToken: confirmationTokenSchema,
  customer: checkoutSchema,
});

export type CheckoutResult =
  | {
      ok: true;
      reference: string;
      confirmationToken: string;
      totalPence: number;
      reused: boolean;
    }
  | {
      ok: false;
      status: 400 | 409 | 422;
      code:
        | 'invalid'
        | 'idempotency-conflict'
        | 'quote-expired'
        | 'quote-used'
        | 'quote-changed'
        | 'items-unavailable'
        | 'fulfilment-changed'
        | 'slot-unavailable'
        | 'production-capacity-unavailable';
      message: string;
    };

function sha256(value: string) {
  return createHash('sha256').update(value).digest('hex');
}

export function newConfirmationToken() {
  return randomBytes(32).toString('base64url');
}

function lineTotal(lines: QuoteLine[]) {
  return lines.reduce(
    (total, line) => total + line.quantity * line.unitPrice,
    0,
  );
}

function responseForOrder(
  order: typeof commerceOrders.$inferSelect,
  confirmationToken: string,
  reused: boolean,
): CheckoutResult {
  const snapshot = orderSnapshotSchema.safeParse(order.snapshot);
  if (!snapshot.success)
    throw new Error('Saved order snapshot failed validation.');
  return {
    ok: true,
    reference: order.reference,
    confirmationToken,
    totalPence: snapshot.data.totalPence,
    reused,
  };
}

export async function readOrderForPayment(confirmationTokenInput: unknown) {
  const token = confirmationTokenSchema.safeParse(confirmationTokenInput);
  if (!token.success) return null;
  const [order] = await getDatabase()
    .select()
    .from(commerceOrders)
    .where(eq(commerceOrders.confirmationTokenHash, sha256(token.data)));
  if (!order) return null;
  const snapshot = orderSnapshotSchema.safeParse(order.snapshot);
  if (!snapshot.success) return null;
  return {
    id: order.id,
    reference: order.reference,
    status: order.status,
    paymentStatus: order.paymentStatus,
    snapshot: snapshot.data,
  };
}

export async function createPersistentOrder(
  input: unknown,
  now = new Date(),
): Promise<CheckoutResult> {
  const parsed = checkoutRequestSchema.safeParse(input);
  if (!parsed.success)
    return {
      ok: false,
      status: 400,
      code: 'invalid',
      message: 'Review your details and choose an available collection time.',
    };

  const request = parsed.data;
  const requestHash = sha256(
    JSON.stringify({
      quoteId: request.quoteId,
      slotId: request.slotId,
      customer: request.customer,
      confirmationToken: request.confirmationToken,
    }),
  );
  const tokenHash = sha256(request.confirmationToken);
  const db = getDatabase();

  try {
    return await db.transaction(async (tx) => {
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtextextended(${request.idempotencyKey}, 0))`,
      );
      const [priorKey] = await tx
        .select()
        .from(commerceOrderIdempotency)
        .where(eq(commerceOrderIdempotency.key, request.idempotencyKey));
      if (priorKey) {
        if (priorKey.payloadHash !== requestHash)
          return {
            ok: false as const,
            status: 409 as const,
            code: 'idempotency-conflict' as const,
            message:
              'This checkout was already submitted with different details.',
          };
        const [order] = await tx
          .select()
          .from(commerceOrders)
          .where(eq(commerceOrders.id, priorKey.orderId));
        if (!order || order.confirmationTokenHash !== tokenHash)
          return {
            ok: false as const,
            status: 409 as const,
            code: 'idempotency-conflict' as const,
            message: 'This checkout could not be safely retried.',
          };
        return responseForOrder(order, request.confirmationToken, true);
      }

      if (!(await storefrontAvailableInTransaction(tx)))
        return {
          ok: false as const,
          status: 409 as const,
          code: 'invalid' as const,
          message: 'Checkout is temporarily unavailable.',
        };

      const quote = await readConfirmedQuoteInTransaction(
        tx,
        request.quoteId,
        now,
      );
      if (!quote)
        return {
          ok: false as const,
          status: 409 as const,
          code: 'quote-expired' as const,
          message:
            'Your quote expired. Request a new quote before placing the order.',
        };
      const [usedQuote] = await tx
        .select({ id: commerceOrders.id })
        .from(commerceOrders)
        .where(eq(commerceOrders.quoteId, quote.id));
      if (usedQuote)
        return {
          ok: false as const,
          status: 409 as const,
          code: 'quote-used' as const,
          message: 'This quote has already been used. Request a new quote.',
        };

      if (request.customer.fulfilment !== quote.fulfilment.methodId)
        return {
          ok: false as const,
          status: 409 as const,
          code: 'fulfilment-changed' as const,
          message: 'Your fulfilment choice changed. Request a new quote.',
        };

      const currentRows = await resolveBasketVariants(
        quote.lines.map(({ slug, variantId }) => ({ slug, variantId })),
        tx,
        true,
      );
      const currentByKey = new Map(
        currentRows.map((row) => [`${row.slug}:${row.variantId}`, row]),
      );
      const currentLines: QuoteLine[] = [];
      for (const line of quote.lines) {
        const current = currentByKey.get(`${line.slug}:${line.variantId}`);
        if (
          !current ||
          !current.published ||
          current.productArchived ||
          current.categoryArchived ||
          current.variantArchived ||
          current.availability !== 'available'
        )
          return {
            ok: false as const,
            status: 409 as const,
            code: 'items-unavailable' as const,
            message: 'An item is no longer available. Review your basket.',
          };
        currentLines.push({
          ...line,
          productName: current.productName,
          variantName: current.variantName,
          unitPrice: current.price,
        });
      }
      if (
        currentLines.some(
          (line, index) =>
            line.unitPrice !== quote.lines[index]?.unitPrice ||
            line.productName !== quote.lines[index]?.productName ||
            line.variantName !== quote.lines[index]?.variantName,
        )
      )
        return {
          ok: false as const,
          status: 409 as const,
          code: 'quote-changed' as const,
          message:
            'Prices or product details changed. Review the updated quote.',
        };

      const itemsSubtotalPence = lineTotal(currentLines);
      if (itemsSubtotalPence !== quote.itemsSubtotal)
        return {
          ok: false as const,
          status: 409 as const,
          code: 'quote-changed' as const,
          message: 'Your quote changed. Review the updated total.',
        };

      const outwardCode =
        request.customer.fulfilment === 'collection'
          ? undefined
          : outwardCodeFromPostcode(request.customer.postcode);
      const fulfilment = await revalidateFulfilmentInTransaction(
        tx,
        quote.fulfilment.methodId,
        itemsSubtotalPence,
        outwardCode,
      );
      if (
        !fulfilment.ok ||
        fulfilment.method.name !== quote.fulfilment.name ||
        fulfilment.method.feePence !== quote.fulfilment.feePence ||
        outwardCode !== quote.fulfilment.outwardCode
      )
        return {
          ok: false as const,
          status: 409 as const,
          code: 'fulfilment-changed' as const,
          message: 'Your fulfilment option changed. Request a new quote.',
        };
      const method = fulfilment.method;

      const totalPence = itemsSubtotalPence + method.feePence;
      if (
        quote.total !== totalPence ||
        !Number.isSafeInteger(totalPence) ||
        totalPence > 2_147_483_647
      )
        return {
          ok: false as const,
          status: 409 as const,
          code: 'quote-changed' as const,
          message: 'Your quote total changed. Review the updated quote.',
        };

      const orderId = randomUUID();
      const allocation = await allocateFulfilmentSlotInTransaction(
        tx,
        request.slotId,
        orderId,
        now,
        method.id,
      );
      if (!allocation.ok)
        return {
          ok: false as const,
          status: 409 as const,
          code: 'slot-unavailable' as const,
          message:
            'That collection time is no longer available. Choose another.',
        };
      const slot = allocation.slot;
      const snapshot: OrderSnapshot = orderSnapshotSchema.parse({
        customer: request.customer,
        lines: currentLines
          .map((line) => ({
            ...line,
            unitPricePence: line.unitPrice,
            lineTotalPence: line.unitPrice * line.quantity,
          }))
          .map(({ unitPrice, ...line }) => line),
        itemsSubtotalPence,
        fulfilment: {
          methodId: method.id,
          name: method.name,
          feePence: method.feePence,
          ...(quote.fulfilment.outwardCode && {
            outwardCode: quote.fulfilment.outwardCode,
          }),
          businessDate: slot.businessDate,
          localStart: slot.localStart,
          localEnd: slot.localEnd,
          startsAt: slot.startsAt.toISOString(),
          endsAt: slot.endsAt.toISOString(),
        },
        totalPence,
      });
      const reference = `AB-TEST-${randomBytes(4).toString('hex').toUpperCase()}`;
      const [order] = await tx
        .insert(commerceOrders)
        .values({
          id: orderId,
          reference,
          quoteId: quote.id,
          allocationId: allocation.allocationId,
          confirmationTokenHash: tokenHash,
          status: 'pending',
          paymentStatus: 'unpaid',
          snapshot,
          createdAt: now,
        })
        .returning();
      if (!order) throw new Error('Order insert did not return a row.');
      const productionReservation =
        await reserveProductionCapacityInTransaction(
          tx,
          orderId,
          slot.businessDate,
          currentLines.reduce((total, line) => total + line.quantity, 0),
          now,
        );
      if (!productionReservation.ok) {
        if (productionReservation.code === 'capacity')
          throw new ProductionCapacityUnavailable();
        throw new Error('Production capacity reservation was invalid.');
      }
      await tx.insert(commerceOrderIdempotency).values({
        key: request.idempotencyKey,
        payloadHash: requestHash,
        orderId,
        createdAt: now,
      });
      return responseForOrder(order, request.confirmationToken, false);
    });
  } catch (error) {
    if (error instanceof ProductionCapacityUnavailable)
      return {
        ok: false,
        status: 409,
        code: 'production-capacity-unavailable',
        message:
          'That collection date has reached its demonstration production limit. Choose another date.',
      };
    throw error;
  }
}

export async function submitPersistentCheckout(
  request: Request,
  createPaymentSession?: (
    confirmationToken: string,
  ) => Promise<{ url: string; sessionId: string } | null>,
) {
  if (request.method !== 'POST')
    return Response.json(
      { message: 'Use POST to submit checkout.' },
      { status: 405, headers: { allow: 'POST', 'cache-control': 'no-store' } },
    );
  let body: unknown;
  try {
    const reader = request.body?.getReader();
    if (!reader) throw new Error('Missing request body.');
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 16_384) {
        await reader.cancel();
        return Response.json(
          { message: 'Checkout request is too large.' },
          { status: 413, headers: { 'cache-control': 'no-store' } },
        );
      }
      chunks.push(value);
    }
    const payload = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
      payload.set(chunk, offset);
      offset += chunk.byteLength;
    }
    body = JSON.parse(new TextDecoder().decode(payload));
  } catch {
    return Response.json(
      { message: 'Send a valid checkout request.' },
      { status: 400, headers: { 'cache-control': 'no-store' } },
    );
  }
  try {
    const result = await createPersistentOrder(body);
    if (!result.ok)
      return Response.json(
        { code: result.code, message: result.message },
        { status: result.status, headers: { 'cache-control': 'no-store' } },
      );
    if (createPaymentSession) {
      try {
        const payment = await createPaymentSession(result.confirmationToken);
        if (payment)
          return Response.json(
            {
              ...result,
              checkoutUrl: payment.url,
              checkoutSessionId: payment.sessionId,
            },
            { headers: { 'cache-control': 'no-store' } },
          );
      } catch {
        return Response.json(
          {
            message:
              'Stripe test Checkout is temporarily unavailable. Try again.',
          },
          { status: 503, headers: { 'cache-control': 'no-store' } },
        );
      }
    }
    return Response.json(result, { headers: { 'cache-control': 'no-store' } });
  } catch (error) {
    console.error(
      'Persistent checkout failed',
      error instanceof Error ? error.name : 'Unexpected error',
    );
    return Response.json(
      { message: 'Checkout is temporarily unavailable. Please try again.' },
      { status: 503, headers: { 'cache-control': 'no-store' } },
    );
  }
}

export async function readOrderConfirmation(
  tokenInput: string,
): Promise<PublicOrder | undefined> {
  const token = confirmationTokenSchema.safeParse(tokenInput);
  if (!token.success) return;
  const [order] = await getDatabase()
    .select()
    .from(commerceOrders)
    .where(eq(commerceOrders.confirmationTokenHash, sha256(token.data)));
  if (!order) return;
  const snapshot = orderSnapshotSchema.safeParse(order.snapshot);
  const status = z
    .enum(['pending', 'accepted', 'ready', 'completed', 'cancelled'])
    .safeParse(order.status);
  if (!snapshot.success || !status.success) return;
  return {
    reference: order.reference,
    status: status.data,
    paymentStatus: 'unpaid',
    snapshot: snapshot.data,
  };
}
