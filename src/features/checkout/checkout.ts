import { z } from 'zod';

export const fulfilmentOptions = {
  collection: { id: 'collection', name: 'Local collection', charge: 0, addressRequired: false, phoneRequired: false },
  local: { id: 'local', name: 'Local delivery', charge: 350, addressRequired: true, phoneRequired: true },
  postage: { id: 'postage', name: 'UK postage', charge: 495, addressRequired: true, phoneRequired: false },
} as const;
export type FulfilmentOption = (typeof fulfilmentOptions)[keyof typeof fulfilmentOptions];

export const customerSchema = z.object({
  name: z.string().trim().min(2, 'Enter your full name.').max(120),
  email: z.string().trim().pipe(z.email('Enter a valid email address.')).pipe(z.string().max(254)),
  phone: z.string().trim().refine((value) => !value || /^[+\d][\d ()-]{6,23}$/.test(value), 'Enter a valid telephone number.'),
});
export type CustomerDetails = z.infer<typeof customerSchema>;
export const addressSchema = z.object({
  address: z.string().trim().min(1, 'Enter your street address.').max(160),
  city: z.string().trim().min(1, 'Enter your town or city.').max(100),
  postcode: z.string().trim().toUpperCase().regex(/^(GIR ?0AA|[A-Z]{1,2}\d[A-Z\d]? ?\d[A-Z]{2})$/, 'Enter a valid UK postcode.'),
});

const collectionSchema = customerSchema.extend({ fulfilment: z.literal(fulfilmentOptions.collection.id) });
const localSchema = customerSchema.extend({
  fulfilment: z.literal(fulfilmentOptions.local.id),
  phone: customerSchema.shape.phone.pipe(z.string().min(1, 'Enter a telephone number for delivery.')),
  ...addressSchema.shape,
});
const postageSchema = customerSchema.extend({ fulfilment: z.literal(fulfilmentOptions.postage.id), ...addressSchema.shape });
export const checkoutSchema = z.discriminatedUnion('fulfilment', [collectionSchema, localSchema, postageSchema]);
