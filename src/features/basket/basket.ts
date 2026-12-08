import { z } from 'zod';
import { catalogue } from '../catalogue/catalogue';

export const maxQuantity = 20;
export const quantitySchema = z.number().int().min(1).max(maxQuantity);
const itemSchema = z.object({ slug: z.string(), variantId: z.string(), quantity: quantitySchema });
export type BasketItem = z.infer<typeof itemSchema>;
export type Basket = BasketItem[];

export const itemKey = ({ slug, variantId }: BasketItem) => `${slug}:${variantId}`;

export function basketLines(basket: Basket) {
  return basket.flatMap((item) => {
    const product = catalogue.get(item.slug);
    const variant = product?.variants.find(({ id }) => id === item.variantId);
    if (!product || !variant) return [];
    return [{ ...item, product, variant, total: item.quantity * variant.price }];
  });
}

export function subtotal(basket: Basket) {
  return basketLines(basket).reduce((sum, line) => sum + line.total, 0);
}

export function addItem(basket: Basket, item: BasketItem): Basket | undefined {
  const [line] = basketLines([item]);
  if (!quantitySchema.safeParse(item.quantity).success || line?.variant.availability !== 'available') return;
  const current = basket.find((entry) => itemKey(entry) === itemKey(item));
  if (!current) return [...basket, item];
  return updateQuantity(basket, itemKey(item), current.quantity + item.quantity);
}

export function updateQuantity(basket: Basket, key: string, quantity: number): Basket | undefined {
  if (!quantitySchema.safeParse(quantity).success) return;
  return basket.map((item) => itemKey(item) === key ? { ...item, quantity } : item);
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
      if (!parsed.success || !basketLines([parsed.data]).length) continue;
      items.set(itemKey(parsed.data), parsed.data);
    }
    return [...items.values()];
  } catch {
    return [];
  }
}
