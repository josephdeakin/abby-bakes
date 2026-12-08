import { z } from 'zod';
import { basketLines, subtotal, type Basket } from '../basket/basket';
import { checkoutSchema, fulfilmentOptions } from '../checkout/checkout';

const orderSchema = z.object({
  reference: z.string().regex(/^AB-DEMO-[A-F0-9]{8}$/),
  customer: checkoutSchema,
  lines: z.array(z.object({
    name: z.string(), variant: z.string(), quantity: z.number().int().positive(), total: z.number().int().nonnegative(),
  })).min(1),
  subtotal: z.number().int().nonnegative(),
  charge: z.number().int().nonnegative(),
});
export type Order = z.infer<typeof orderSchema>;
const key = 'abby-bakes:demo-order:v1';

export function submitDemoOrder(basket: Basket, input: unknown): Order {
  const customer = checkoutSchema.parse(input);
  const lines = basketLines(basket);
  if (!lines.length || lines.length !== basket.length || lines.some(({ variant }) => variant.availability !== 'available')) {
    throw new Error('Review your basket before placing the demo order.');
  }
  const charge = fulfilmentOptions.find(({ id }) => id === customer.fulfilment)?.charge ?? 0;
  const bytes = crypto.getRandomValues(new Uint32Array(1));
  const order: Order = {
    reference: `AB-DEMO-${bytes[0].toString(16).padStart(8, '0').toUpperCase()}`,
    customer,
    lines: lines.map(({ product, variant, quantity, total }) => ({
      name: product.name, variant: variant.name, quantity, total,
    })),
    subtotal: subtotal(basket),
    charge,
  };
  sessionStorage.setItem(key, JSON.stringify(order));
  return order;
}

export function readDemoOrder(): Order | undefined {
  try {
    const parsed = orderSchema.safeParse(JSON.parse(sessionStorage.getItem(key) || 'null'));
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}
