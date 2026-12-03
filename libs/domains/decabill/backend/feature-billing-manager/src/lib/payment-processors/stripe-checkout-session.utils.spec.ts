import {
  buildStripeCheckoutSessionCreateParams,
  buildStripeSetupSessionCreateParams,
  fromStripeAmount,
  toStripeAmount,
} from './stripe-checkout-session.utils';

describe('Stripe amounts (smallest currency unit)', () => {
  it('keeps two-decimal currencies at ×100 (EUR unchanged)', () => {
    expect(toStripeAmount(99.5, 'EUR')).toBe(9950);
    expect(toStripeAmount(0.1 + 0.2, 'eur')).toBe(30);
    expect(toStripeAmount(12.345, 'USD')).toBe(Math.round(12.345 * 100));
    expect(fromStripeAmount(9950, 'eur')).toBe(99.5);
    // Missing currency: two decimals as before.
    expect(fromStripeAmount(9950, undefined)).toBe(99.5);
  });

  it('sends zero-decimal currencies as whole units', () => {
    expect(toStripeAmount(1500, 'JPY')).toBe(1500);
    expect(toStripeAmount(1499.6, 'KRW')).toBe(1500);
    expect(fromStripeAmount(1500, 'jpy')).toBe(1500);
  });

  it('sends three-decimal currencies ×1000 rounded to the nearest 10 (last digit 0)', () => {
    expect(toStripeAmount(5.124, 'KWD')).toBe(5120);
    expect(toStripeAmount(5.125, 'BHD')).toBe(5130);
    expect(toStripeAmount(1.5, 'TND')).toBe(1500);
    expect(fromStripeAmount(5120, 'kwd')).toBe(5.12);
  });

  it('sends ISK / UGX as two-decimal whole units', () => {
    expect(toStripeAmount(1234.4, 'ISK')).toBe(123400);
    expect(fromStripeAmount(123400, 'UGX')).toBe(1234);
  });
});

describe('buildStripeCheckoutSessionCreateParams', () => {
  const baseParams = {
    invoiceId: 'inv-1',
    amount: 99.5,
    currency: 'EUR',
    customerEmail: 'customer@example.com',
    successUrl: 'https://billing.example.com/success',
    cancelUrl: 'https://billing.example.com/cancel',
    idempotencyKey: 'pay-inv-1',
    metadata: {
      invoiceId: 'inv-1',
      subscriptionId: 'sub-1',
      userId: 'user-1',
      invoiceNumber: 'INV-001',
      tenantId: 'default',
    },
  };

  it('uses the currency minor units for the unit amount', () => {
    expect(
      buildStripeCheckoutSessionCreateParams(baseParams, { fraudProtectionEnabled: false }).line_items[0].price_data
        .unit_amount,
    ).toBe(9950);
    expect(
      buildStripeCheckoutSessionCreateParams(
        { ...baseParams, amount: 1500, currency: 'JPY' },
        { fraudProtectionEnabled: false },
      ).line_items[0].price_data,
    ).toEqual(expect.objectContaining({ currency: 'jpy', unit_amount: 1500 }));
  });

  it('includes Radar-driven 3DS options when fraud protection is enabled', () => {
    expect(buildStripeCheckoutSessionCreateParams(baseParams, { fraudProtectionEnabled: true })).toMatchObject({
      payment_method_options: {
        card: {
          request_three_d_secure: 'automatic',
        },
      },
    });
  });

  it('omits fraud protection options when disabled', () => {
    const params = buildStripeCheckoutSessionCreateParams(baseParams, { fraudProtectionEnabled: false });

    expect(params).not.toHaveProperty('payment_method_options');
  });

  it('includes setup_future_usage on payment intents', () => {
    expect(buildStripeCheckoutSessionCreateParams(baseParams, { fraudProtectionEnabled: false })).toMatchObject({
      payment_intent_data: {
        setup_future_usage: 'off_session',
      },
    });
  });

  it('builds setup session params with customer and setup_intent metadata', () => {
    expect(
      buildStripeSetupSessionCreateParams({
        stripeCustomerId: 'cus_1',
        currency: 'EUR',
        successUrl: 'https://example.com/ok',
        cancelUrl: 'https://example.com/cancel',
        idempotencyKey: 'k',
        metadata: { userId: 'u1', tenantId: 'default' },
      }),
    ).toMatchObject({
      mode: 'setup',
      currency: 'eur',
      customer: 'cus_1',
      setup_intent_data: {
        metadata: { userId: 'u1', tenantId: 'default' },
      },
    });
  });
});
