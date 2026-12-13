import { z } from 'zod';

export const productionDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    const date = new Date(`${value}T00:00:00.000Z`);
    return (
      Number.isFinite(date.getTime()) &&
      date.toISOString().slice(0, 10) === value
    );
  });

export const productionRowSchema = z.object({
  slug: z.string().min(1),
  variantId: z.string().min(1),
  productName: z.string().min(1),
  variantName: z.string().min(1),
  unit: z.literal('ordered unit'),
  quantity: z.number().int().positive(),
  orderCount: z.number().int().positive(),
});

export type ProductionRow = z.infer<typeof productionRowSchema>;

export const productionLineSchema = z.object({
  reference: z.string().min(1),
  slug: z.string().min(1),
  variantId: z.string().min(1),
  productName: z.string().min(1),
  variantName: z.string().min(1),
  quantity: z.number().int().positive(),
});

export type ProductionLine = z.infer<typeof productionLineSchema>;
