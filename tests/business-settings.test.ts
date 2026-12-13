import { describe, expect, it } from 'vitest';
import { businessSettingsInputSchema } from '../src/modules/settings/server';

const valid = {
  contactEmail: 'hello@example.test',
  contactPhone: '+44 (0)20 7123 4567',
  contactAddress: 'London, United Kingdom',
  storefrontAvailable: true,
};

describe('business settings validation', () => {
  it('accepts optional, well-formed contact data and preserves availability', () => {
    expect(businessSettingsInputSchema.parse(valid)).toEqual(valid);
    expect(
      businessSettingsInputSchema.parse({
        contactEmail: '',
        contactPhone: '',
        contactAddress: '',
        storefrontAvailable: false,
      }),
    ).toEqual({
      contactEmail: null,
      contactPhone: null,
      contactAddress: null,
      storefrontAvailable: false,
    });
  });

  it('rejects malformed email, phone, control characters and non-boolean availability', () => {
    for (const value of [
      { ...valid, contactEmail: 'not-an-email' },
      { ...valid, contactPhone: 'call me' },
      { ...valid, contactAddress: 'Address\u0000hidden' },
      { ...valid, storefrontAvailable: 'true' },
    ])
      expect(businessSettingsInputSchema.safeParse(value).success).toBe(false);
  });
});
