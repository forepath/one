import { isCheckoutUrl } from './container.component';

jest.mock('../billing-country-options', () => ({
  BILLING_COUNTRY_OPTIONS: [],
  getCountryDisplayName: (code: string) => code,
}));

describe('isCheckoutUrl', () => {
  it('matches the checkout page with or without query string and fragment', () => {
    expect(isCheckoutUrl('/orders/checkout')).toBe(true);
    expect(isCheckoutUrl('/orders/checkout/')).toBe(true);
    expect(isCheckoutUrl('/orders/checkout?x=1#top')).toBe(true);
  });

  it('does not match other order pages', () => {
    expect(isCheckoutUrl('/orders/articles')).toBe(false);
    expect(isCheckoutUrl('/orders/subscriptions?editCartItem=1')).toBe(false);
    expect(isCheckoutUrl('/orders/checkout-help')).toBe(false);
  });
});
