import { z } from 'zod';
import { checkoutSchema } from '../checkout/shared.ts';
import { fulfilmentIdSchema } from '../fulfilment/shared.ts';

export const orderSnapshotSchema = z.object({
  customer: checkoutSchema,
  lines: z
    .array(
      z.object({
        slug: z.string().min(1).max(80),
        variantId: z.string().min(1).max(80),
        productName: z.string().min(1).max(160),
        variantName: z.string().min(1).max(120),
        quantity: z.number().int().positive().max(20),
        unitPricePence: z.number().int().nonnegative(),
        lineTotalPence: z.number().int().nonnegative(),
      }),
    )
    .min(1)
    .max(100),
  itemsSubtotalPence: z.number().int().nonnegative(),
  fulfilment: z.object({
    methodId: fulfilmentIdSchema,
    name: z.string().min(1).max(80),
    feePence: z.number().int().nonnegative(),
    outwardCode: z.string().optional(),
    businessDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    localStart: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
    localEnd: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
    startsAt: z.iso.datetime(),
    endsAt: z.iso.datetime(),
  }),
  totalPence: z.number().int().nonnegative(),
});

export const confirmationTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
export const orderStatuses = [
  'pending',
  'accepted',
  'ready',
  'completed',
  'cancelled',
] as const;
export const orderStatusSchema = z.enum(orderStatuses);
export type OrderStatus = z.infer<typeof orderStatusSchema>;

export type OrderSnapshot = z.infer<typeof orderSnapshotSchema>;

export type PublicOrder = {
  reference: string;
  status: 'pending' | 'accepted' | 'ready' | 'completed' | 'cancelled';
  paymentStatus: 'unpaid';
  snapshot: OrderSnapshot;
};
