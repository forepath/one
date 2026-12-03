import { meetsStripeMinimumCharge, stripeMinimumChargeAmount } from './stripe-minimum-charge.constants';

describe('Stripe minimum charge amounts', () => {
  it('knows the minimums of common settlement currencies', () => {
    expect(stripeMinimumChargeAmount('EUR')).toBe(0.5);
    expect(stripeMinimumChargeAmount('usd')).toBe(0.5);
    expect(stripeMinimumChargeAmount('GBP')).toBe(0.3);
    expect(stripeMinimumChargeAmount('JPY')).toBe(50);
    expect(stripeMinimumChargeAmount(null)).toBe(0.5);
  });

  it('has no minimum for unlisted currencies', () => {
    expect(stripeMinimumChargeAmount('ISK')).toBeNull();
    expect(meetsStripeMinimumCharge(0.01, 'ISK')).toBe(true);
  });

  it('compares amounts in the currency', () => {
    expect(meetsStripeMinimumCharge(49, 'JPY')).toBe(false);
    expect(meetsStripeMinimumCharge(50, 'JPY')).toBe(true);
    expect(meetsStripeMinimumCharge(0.49, 'USD')).toBe(false);
  });
});
