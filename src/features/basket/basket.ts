import { z } from 'zod';
import type { Product } from '../../modules/catalogue/shared';

export const maxQuantity = 20;
export const quantitySchema = z.number().int().min(1).max(maxQuantity);
const itemSchema = z.object({ slug: z.string(), variantId: z.string(), quantity: quantitySchema });
export type BasketItem = z.infer<typeof itemSchema>;
export type Basket = BasketItem[];

export const itemKey = ({ slug, variantId }: BasketItem) => `${slug}:${variantId}`;

function resolveItem({ slug, variantId }: BasketItem, products: readonly Product[]) {
  const product = products.find((item) => item.slug === slug);
  if (!product) return;
  const variant = product.variants.find(({ id }) => id === variantId);
  if (variant) return { product, variant };
}

export function basketLines(basket: Basket, products: readonly Product[]) {
  return basket.flatMap((item) => {
    const resolved = resolveItem(item, products);
    return resolved ? [{ ...item, ...resolved, total: item.quantity * resolved.variant.price }] : [];
  });
}

export function subtotal(lines: ReturnType<typeof basketLines>) {
  return lines.reduce((sum, line) => sum + line.total, 0);
}

export function addItem(basket: Basket, item: BasketItem, products: readonly Product[]): Basket | undefined {
  if (!quantitySchema.safeParse(item.quantity).success || resolveItem(item, products)?.variant.availability !== 'available') return;
  const key = itemKey(item);
  const current = basket.find((entry) => itemKey(entry) === key);
  if (!current) return [...basket, item];
  return updateQuantity(basket, key, current.quantity + item.quantity);
}

export function updateQuantity(basket: Basket, key: string, quantity: number): Basket | undefined {
  if (!quantitySchema.safeParse(quantity).success) return;
  const index = basket.findIndex((item) => itemKey(item) === key);
  if (index === -1) return;
  const updated = [...basket];
  updated[index] = { ...basket[index], quantity };
  return updated;
}

export function removeItem(basket: Basket, key: string): Basket {
  return basket.filter((item) => itemKey(item) !== key);
}

export function decodeBasket(value: string): Basket {
  try {
    const decoded: unknown = JSON.parse(value);
    if (!Array.isArray(decoded)) return [];
    const items = new Map<string, BasketItem>();
    for (const entry of decoded) {
      const parsed = itemSchema.safeParse(entry);
      if (!parsed.success) continue;
      items.set(itemKey(parsed.data), parsed.data);
    }
    return [...items.values()];
  } catch {
    return [];
  }
}
