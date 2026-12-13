import { z } from 'zod';

export const fulfilmentIds = ['collection', 'local', 'postage'] as const;
export const fulfilmentIdSchema = z.enum(fulfilmentIds);
export type FulfilmentId = (typeof fulfilmentIds)[number];

export const fulfilmentRequirements: Record<
  FulfilmentId,
  {
    addressRequired: boolean;
    phoneRequired: boolean;
    postcodeRequired: boolean;
  }
> = {
  collection: {
    addressRequired: false,
    phoneRequired: false,
    postcodeRequired: false,
  },
  local: { addressRequired: true, phoneRequired: true, postcodeRequired: true },
  postage: {
    addressRequired: true,
    phoneRequired: false,
    postcodeRequired: true,
  },
};

export const postcodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(
    /^(GIR ?0AA|[A-Z]{1,2}\d[A-Z\d]? ?\d[A-Z]{2})$/,
    'Enter a valid UK postcode.',
  );

export type FulfilmentMethod = {
  id: FulfilmentId;
  name: string;
  enabled: boolean;
  feePence: number;
  minimumSubtotalPence: number;
  eligibleOutwardCodes: string[];
  revision: number;
};

export function normalisePostcode(value: string) {
  return value.trim().toUpperCase().replaceAll(' ', '');
}

export function outwardCodeFromPostcode(value: string) {
  const postcode = normalisePostcode(value);
  if (postcode === 'GIR0AA') return 'GIR0AA';
  const match = /^([A-Z]{1,2}\d[A-Z\d]?)\d[A-Z]{2}$/.exec(postcode);
  return match?.[1];
}

export function isEligibleOutwardCode(
  outwardCode: string,
  allowedCodes: readonly string[],
) {
  return allowedCodes.length === 0 || allowedCodes.includes(outwardCode);
}
