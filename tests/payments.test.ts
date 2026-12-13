import { afterEach, describe, expect, it, vi } from 'vitest';
import { stripeTestModeConfigured } from '../src/modules/payments/server';
import { stripeCheckoutSessionSchema } from '../src/modules/payments/shared';

afterEach(() => vi.unstubAllEnvs());

describe('Stripe test-mode boundary', () => {
  it('enables only a test secret key', () => {
    vi.stubEnv('SITE_URL', 'https://abby.example.test');
    vi.stubEnv('STRIPE_SECRET_KEY', 'sk_test_exampleKey123456789');
    expect(stripeTestModeConfigured()).toBe(true);
    vi.stubEnv('STRIPE_SECRET_KEY', 'sk_live_exampleKey123456789');
    expect(stripeTestModeConfigured()).toBe(false);
    vi.stubEnv('STRIPE_SECRET_KEY', 'rk_test_exampleRestrictedKey');
    expect(stripeTestModeConfigured()).toBe(false);
  });

  it('accepts only test sessions at the hosted Checkout origin', () => {
    expect(
      stripeCheckoutSessionSchema.safeParse({
        id: 'cs_test_example123',
        url: 'https://checkout.stripe.com/c/pay/cs_test_example123',
        expires_at: 1_800_000_000,
        amount_total: 1200,
        currency: 'gbp',
        livemode: false,
        payment_status: 'unpaid',
        status: 'open',
      }).success,
    ).toBe(true);
    for (const invalid of [
      {
        id: 'cs_live_example123',
        url: 'https://checkout.stripe.com/c/pay/cs_live_example123',
        expires_at: 1_800_000_000,
        amount_total: 1200,
        currency: 'gbp',
        livemode: false,
        payment_status: 'unpaid',
        status: 'open',
      },
      {
        id: 'cs_test_example123',
        url: 'https://attacker.example/collect',
        expires_at: 1_800_000_000,
        amount_total: 1200,
        currency: 'gbp',
        livemode: false,
        payment_status: 'unpaid',
        status: 'open',
      },
      {
        id: 'cs_test_example123',
        url: 'https://checkout.stripe.com/c/pay/cs_test_example123',
        expires_at: 1_800_000_000,
        amount_total: 1200,
        currency: 'gbp',
        livemode: true,
        payment_status: 'unpaid',
        status: 'open',
      },
    ])
      expect(stripeCheckoutSessionSchema.safeParse(invalid).success).toBe(
        false,
      );
  });
});
