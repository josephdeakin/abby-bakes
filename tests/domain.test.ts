import { describe, expect, it } from 'vitest';
import assert from 'node:assert/strict';
import { addItem, basketLines, decodeBasket, removeItem, subtotal, updateQuantity } from '../src/features/basket/basket';
import { checkoutSchema } from '../src/features/checkout/checkout';
import { demoProducts } from '../src/modules/catalogue/demo-data.server';

const item = { slug: 'chocolate-chunk-cookies', variantId: 'four', quantity: 1 };

describe('basket', () => {
  it('combines matching variants and prices separate sizes in pence', () => {
    const basket = addItem([item], item, demoProducts);
    assert.ok(basket);
    const mixed = addItem(basket, { ...item, variantId: 'six' }, demoProducts);
    assert.ok(mixed);
    const lines = basketLines(mixed, demoProducts);
    expect(lines.map(({ total }) => total)).toEqual([2400, 1650]);
    expect(subtotal(lines)).toBe(4050);
  });

  it.each([0, -1, 1.5, 21, NaN])('rejects invalid quantities (%s)', (quantity) => {
    expect(addItem([], { ...item, quantity }, demoProducts)).toBeUndefined();
    expect(updateQuantity([item], 'chocolate-chunk-cookies:four', quantity)).toBeUndefined();
  });

  it('rejects unavailable or unknown variants and caps merged quantities', () => {
    expect(addItem([], { ...item, slug: 'raspberry-blondies' }, demoProducts)).toBeUndefined();
    expect(addItem([], { ...item, variantId: 'unknown' }, demoProducts)).toBeUndefined();
    expect(addItem([{ ...item, quantity: 20 }], item, demoProducts)).toBeUndefined();
  });

  it('updates and removes only the selected variant', () => {
    const other = { ...item, variantId: 'six' };
    const basket = updateQuantity([item, other], 'chocolate-chunk-cookies:four', 3);
    assert.ok(basket);
    expect(subtotal(basketLines(basket, demoProducts))).toBe(5250);
    expect(removeItem(basket, 'chocolate-chunk-cookies:four')).toEqual([other]);
    expect(updateQuantity(basket, 'chocolate-chunk-cookies:missing', 2)).toBeUndefined();
  });

  it('recovers saved items without trusting their current availability', () => {
    const missing = { ...item, variantId: 'missing' };
    const basket = decodeBasket(JSON.stringify([item, item, {}, missing]));
    expect(basket).toEqual([item, missing]);
    expect(basketLines(basket, demoProducts).map(({ variantId }) => variantId)).toEqual([item.variantId]);
    expect(decodeBasket('{invalid')).toEqual([]);
  });
});

describe('checkout', () => {
  const customer = { name: ' Sample Buyer ', email: 'demo@example.com', phone: '' };
  const address = { address: '1 Example Street', city: 'London', postcode: 'sw1a 1aa' };

  it('accepts collection without an address and trims customer details', () => {
    expect(checkoutSchema.parse({ ...customer, fulfilment: 'collection' }).name).toBe('Sample Buyer');
  });

  it('requires a valid address and phone for local delivery', () => {
    expect(checkoutSchema.safeParse({ ...customer, ...address, fulfilment: 'local' }).success).toBe(false);
    expect(checkoutSchema.safeParse({ ...customer, phone: '07000 000000', fulfilment: 'local' }).success).toBe(false);
    expect(checkoutSchema.safeParse({ ...customer, ...address, phone: '07000 000000', fulfilment: 'local' }).success).toBe(true);
  });

  it('normalises the postcode for UK postage and validates email and postcode', () => {
    const input = { ...customer, ...address, fulfilment: 'postage' };
    expect(checkoutSchema.parse(input)).toMatchObject({ postcode: 'SW1A 1AA' });
    expect(checkoutSchema.safeParse({ ...input, postcode: 'wrong', email: 'wrong' }).success).toBe(false);
  });
});
