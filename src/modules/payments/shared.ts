import { z } from 'zod';

export const stripeCheckoutSessionSchema = z.object({
  id: z.string().regex(/^cs_test_[A-Za-z0-9]+$/),
  url: z
    .url()
    .refine((value) => new URL(value).origin === 'https://checkout.stripe.com'),
  expires_at: z.number().int().positive(),
  amount_total: z.number().int().positive(),
  currency: z.literal('gbp'),
  livemode: z.literal(false),
  payment_status: z.literal('unpaid'),
  status: z.literal('open'),
});

export type StripeCheckoutSession = z.infer<typeof stripeCheckoutSessionSchema>;
