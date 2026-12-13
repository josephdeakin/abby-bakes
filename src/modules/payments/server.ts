import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { getDatabase } from '../../infrastructure/db/connection.server.ts';
import { readOrderForPayment } from '../orders/server.ts';
import { stripePaymentAttempts } from './schema.ts';
import { stripeCheckoutSessionSchema } from './shared.ts';

const checkoutRequestSchema = z.object({
  confirmationToken: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
});
const stripeApiUrl = 'https://api.stripe.com/v1/checkout/sessions';
const reservationMinutes = 60;

type PaymentOrder = NonNullable<
  Awaited<ReturnType<typeof readOrderForPayment>>
>;

export function stripeTestModeConfigured() {
  return (
    /^sk_test_[A-Za-z0-9]+$/.test(process.env.STRIPE_SECRET_KEY ?? '') &&
    siteOrigin() !== null
  );
}

function readStripeSecret() {
  const key = process.env.STRIPE_SECRET_KEY;
  return key && /^sk_test_[A-Za-z0-9]+$/.test(key) ? key : null;
}

function siteOrigin() {
  const parsed = z.url().safeParse(process.env.SITE_URL);
  if (!parsed.success) return null;
  const url = new URL(parsed.data);
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (
    url.origin !== parsed.data ||
    (url.protocol !== 'https:' && !(loopback && url.protocol === 'http:'))
  )
    return null;
  return url.origin;
}

function sessionForm(order: PaymentOrder, origin: string, expiresAt: Date) {
  const snapshot = order.snapshot;
  const form = new URLSearchParams({
    mode: 'payment',
    success_url: `${origin}/order/confirmation/?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${origin}/checkout/?payment_cancelled=1`,
    client_reference_id: order.reference,
    customer_email: order.snapshot.customer.email,
    expires_at: String(Math.floor(expiresAt.getTime() / 1000)),
    'payment_method_types[0]': 'card',
    'metadata[order_id]': order.id,
    'payment_intent_data[metadata][order_id]': order.id,
  });
  snapshot.lines.forEach((line, index) => {
    form.set(`line_items[${index}][quantity]`, String(line.quantity));
    form.set(`line_items[${index}][price_data][currency]`, 'gbp');
    form.set(
      `line_items[${index}][price_data][unit_amount]`,
      String(line.unitPricePence),
    );
    form.set(
      `line_items[${index}][price_data][product_data][name]`,
      `${line.productName} — ${line.variantName}`,
    );
  });
  if (snapshot.fulfilment.feePence > 0) {
    const index = snapshot.lines.length;
    form.set(`line_items[${index}][quantity]`, '1');
    form.set(`line_items[${index}][price_data][currency]`, 'gbp');
    form.set(
      `line_items[${index}][price_data][unit_amount]`,
      String(snapshot.fulfilment.feePence),
    );
    form.set(
      `line_items[${index}][price_data][product_data][name]`,
      snapshot.fulfilment.name,
    );
  }
  return form;
}

export type StripeSessionResult =
  | { ok: true; url: string; sessionId: string; reused: boolean }
  | { ok: false; status: 400 | 404 | 409 | 503; message: string };

export async function createStripeCheckoutSession(
  input: unknown,
  fetcher: typeof fetch = fetch,
  now = new Date(),
): Promise<StripeSessionResult> {
  const parsed = checkoutRequestSchema.safeParse(input);
  if (!parsed.success)
    return { ok: false, status: 400, message: 'Invalid payment request.' };
  const secret = readStripeSecret();
  if (!secret)
    return {
      ok: false,
      status: 503,
      message: 'Stripe test Checkout is not configured.',
    };
  const origin = siteOrigin();
  if (!origin)
    return {
      ok: false,
      status: 503,
      message: 'The storefront origin is not configured for Stripe Checkout.',
    };

  const order = await readOrderForPayment(parsed.data.confirmationToken);
  if (!order) return { ok: false, status: 404, message: 'Order not found.' };
  if (order.status !== 'pending' || order.paymentStatus !== 'unpaid')
    return {
      ok: false,
      status: 409,
      message: 'This order is not available for payment.',
    };
  if (order.snapshot.totalPence <= 0)
    return { ok: false, status: 409, message: 'Order total is invalid.' };
  const calculatedTotal =
    order.snapshot.lines.reduce((sum, line) => {
      if (line.lineTotalPence !== line.unitPricePence * line.quantity)
        return Number.NaN;
      return sum + line.lineTotalPence;
    }, 0) + order.snapshot.fulfilment.feePence;
  if (calculatedTotal !== order.snapshot.totalPence)
    return { ok: false, status: 409, message: 'Order total is invalid.' };
  if (
    order.snapshot.lines.length +
      (order.snapshot.fulfilment.feePence > 0 ? 1 : 0) >
    100
  )
    return {
      ok: false,
      status: 409,
      message: 'This order has too many line items for Stripe Checkout.',
    };

  const db = getDatabase();
  let [attempt] = await db
    .select()
    .from(stripePaymentAttempts)
    .where(eq(stripePaymentAttempts.orderId, order.id));
  if (
    attempt?.status === 'open' &&
    attempt.checkoutUrl &&
    attempt.providerSessionId
  )
    return {
      ok: true,
      url: attempt.checkoutUrl,
      sessionId: attempt.providerSessionId,
      reused: true,
    };
  if (!attempt) {
    const expiresAt = new Date(now.getTime() + reservationMinutes * 60_000);
    [attempt] = await db
      .insert(stripePaymentAttempts)
      .values({
        id: randomUUID(),
        orderId: order.id,
        idempotencyKey: `abby-checkout-${randomUUID()}`,
        amountPence: order.snapshot.totalPence,
        expiresAt,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoNothing({ target: stripePaymentAttempts.orderId })
      .returning();
    if (!attempt) {
      [attempt] = await db
        .select()
        .from(stripePaymentAttempts)
        .where(eq(stripePaymentAttempts.orderId, order.id));
    }
  }
  if (!attempt)
    return {
      ok: false,
      status: 503,
      message: 'Payment setup is temporarily unavailable.',
    };
  if (attempt.amountPence !== order.snapshot.totalPence)
    return {
      ok: false,
      status: 409,
      message: 'The order total no longer matches its payment attempt.',
    };
  if (attempt.expiresAt.getTime() <= now.getTime())
    return {
      ok: false,
      status: 409,
      message: 'This payment attempt has expired.',
    };

  try {
    const response = await fetcher(stripeApiUrl, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${secret}`,
        'content-type': 'application/x-www-form-urlencoded',
        'idempotency-key': attempt.idempotencyKey,
      },
      body: sessionForm(order, origin, attempt.expiresAt),
      signal: AbortSignal.timeout(10_000),
    });
    const payload: unknown = await response.json();
    if (!response.ok) throw new Error('Stripe session request rejected.');
    const session = stripeCheckoutSessionSchema.safeParse(payload);
    if (
      !session.success ||
      session.data.amount_total !== order.snapshot.totalPence ||
      session.data.expires_at !== Math.floor(attempt.expiresAt.getTime() / 1000)
    )
      throw new Error('Stripe session response was invalid.');
    const [saved] = await db
      .update(stripePaymentAttempts)
      .set({
        providerSessionId: session.data.id,
        checkoutUrl: session.data.url,
        status: 'open',
        updatedAt: now,
      })
      .where(eq(stripePaymentAttempts.id, attempt.id))
      .returning();
    if (!saved) throw new Error('Stripe session could not be saved.');
    return {
      ok: true,
      url: session.data.url,
      sessionId: session.data.id,
      reused: false,
    };
  } catch {
    await db
      .update(stripePaymentAttempts)
      .set({ status: 'failed', updatedAt: now })
      .where(eq(stripePaymentAttempts.id, attempt.id));
    return {
      ok: false,
      status: 503,
      message: 'Stripe test Checkout is temporarily unavailable. Try again.',
    };
  }
}

export async function createConfiguredStripeSession(token: string) {
  if (!stripeTestModeConfigured()) return null;
  const result = await createStripeCheckoutSession({
    confirmationToken: token,
  });
  if (!result.ok) throw new Error(result.message);
  return { url: result.url, sessionId: result.sessionId };
}
