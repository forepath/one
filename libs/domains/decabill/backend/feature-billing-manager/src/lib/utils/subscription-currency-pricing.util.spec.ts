import {
  BILLING_CURRENCY_PRICING_CONFIG_KEY,
  extractSubscriptionCurrencyPricing,
  isEurCurrency,
  parseSubscriptionCurrencyPricing,
  withSubscriptionCurrencyPricing,
} from './subscription-currency-pricing.util';

describe('subscription-currency-pricing.util', () => {
  const derived = { currency: 'USD', source: 'derived', rate: 1.1, rateDate: '2026-12-01' };

  it('isEurCurrency treats a missing currency as EUR', () => {
    expect(isEurCurrency(undefined)).toBe(true);
    expect(isEurCurrency('eur')).toBe(true);
    expect(isEurCurrency('USD')).toBe(false);
  });

  it('parses valid snapshots and rejects malformed ones', () => {
    expect(parseSubscriptionCurrencyPricing(derived)).toEqual(derived);
    expect(
      parseSubscriptionCurrencyPricing({
        currency: 'chf',
        source: 'explicit',
        rate: null,
        rateDate: null,
        amount: '9.5',
      }),
    ).toEqual({ currency: 'CHF', source: 'explicit', rate: null, rateDate: null, amount: 9.5 });
    expect(parseSubscriptionCurrencyPricing({ ...derived, rate: null })).toBeNull();
    expect(parseSubscriptionCurrencyPricing({ currency: 'USD', source: 'explicit', rate: 1 })).toBeNull();
    expect(parseSubscriptionCurrencyPricing({ currency: 'USD', source: 'other' })).toBeNull();
    expect(parseSubscriptionCurrencyPricing('x')).toBeNull();
  });

  it('extracts the first snapshot of the items', () => {
    expect(
      extractSubscriptionCurrencyPricing([
        { configSnapshot: { serverType: 'cx22' } },
        { configSnapshot: { [BILLING_CURRENCY_PRICING_CONFIG_KEY]: derived } },
      ]),
    ).toEqual(derived);
    expect(extractSubscriptionCurrencyPricing([{ configSnapshot: {} }])).toBeNull();
  });

  it('writes the snapshot without touching other keys; null keeps the config as is', () => {
    expect(withSubscriptionCurrencyPricing({ serverType: 'cx22' }, null)).toEqual({ serverType: 'cx22' });
    expect(withSubscriptionCurrencyPricing({ serverType: 'cx22' }, derived as never)).toEqual({
      serverType: 'cx22',
      [BILLING_CURRENCY_PRICING_CONFIG_KEY]: derived,
    });
  });
});
