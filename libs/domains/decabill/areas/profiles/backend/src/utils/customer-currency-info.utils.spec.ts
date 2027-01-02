import { buildCustomerCurrencyInfo } from './customer-currency-info.utils';

describe('buildCustomerCurrencyInfo', () => {
  const currencies = { openItems: jest.fn(), tenantDefaultCurrency: () => 'CHF' };

  it('gives the stored currency and what blocks a change', async () => {
    const currencyBlockers = [{ reason: 'invoices', count: 2 }];

    currencies.openItems.mockResolvedValue(currencyBlockers);

    await expect(
      buildCustomerCurrencyInfo(currencies as never, { userId: 'u1', billingCurrency: 'usd' }),
    ).resolves.toEqual({
      billingCurrency: 'USD',
      effectiveCurrency: 'USD',
      currencyChangeable: false,
      currencyBlockers,
    });
  });

  it('falls back to the currency of the tenant', async () => {
    currencies.openItems.mockResolvedValue([]);

    await expect(
      buildCustomerCurrencyInfo(currencies as never, { userId: 'u1', billingCurrency: null }),
    ).resolves.toEqual({
      billingCurrency: null,
      effectiveCurrency: 'CHF',
      currencyChangeable: true,
      currencyBlockers: [],
    });
  });
});
