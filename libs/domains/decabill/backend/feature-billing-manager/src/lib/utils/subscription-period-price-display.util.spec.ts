import { CurrencyPriceUnavailableException } from '../services/currency-pricing.service';
import { TaxCalculationService } from '../services/tax-calculation.service';
import { TaxRateConfigService } from '../services/tax-rate-config.service';

import { BILLING_CURRENCY_PRICING_CONFIG_KEY } from './subscription-currency-pricing.util';
import { resolvePeriodTotalPriceInCurrency } from './subscription-period-price-display.util';

describe('resolvePeriodTotalPriceInCurrency', () => {
  const plan = { id: 'plan-1', taxCategory: 'standard' } as never;
  const taxCalculationService = new TaxCalculationService(new TaxRateConfigService());
  const computeOptions = {
    taxTreatment: {
      taxMode: 'domestic_vat',
      taxCountryCode: 'DE',
      chargeVat: true,
      invoiceNote: '',
      einvoiceTaxCategoryCode: 'S',
      issuerIsInEu: true,
    },
  } as never;
  const snapshot = { currency: 'USD', source: 'explicit', amount: 10, rate: 1.1, rateDate: '2026-12-01' };
  const items = [{ configSnapshot: { [BILLING_CURRENCY_PRICING_CONFIG_KEY]: snapshot } }];
  const providerServerTypesService = { getServerTypes: jest.fn().mockResolvedValue([]) } as never;

  it('prices the plan from the snapshot and adds tax', async () => {
    const planPeriodNet = jest.fn().mockResolvedValue(10);

    await expect(
      resolvePeriodTotalPriceInCurrency({
        currency: 'USD',
        plan,
        items,
        subscriptionCurrencyPricing: { planPeriodNet } as never,
        providerServerTypesService,
        taxCalculationService,
        computeOptions,
      }),
    ).resolves.toBe(11.9);
    expect(planPeriodNet).toHaveBeenCalledWith(
      expect.objectContaining({ currency: 'USD', plan, snapshot: expect.objectContaining({ currency: 'USD' }) }),
    );
  });

  it('shows no price without an exchange rate or without the pricing service', async () => {
    const planPeriodNet = jest.fn().mockRejectedValue(new CurrencyPriceUnavailableException('USD', '2026-12-03'));

    await expect(
      resolvePeriodTotalPriceInCurrency({
        currency: 'USD',
        plan,
        items,
        subscriptionCurrencyPricing: { planPeriodNet } as never,
        providerServerTypesService,
        taxCalculationService,
      }),
    ).resolves.toBeUndefined();
    await expect(
      resolvePeriodTotalPriceInCurrency({
        currency: 'USD',
        plan,
        items,
        subscriptionCurrencyPricing: undefined,
        providerServerTypesService,
        taxCalculationService,
      }),
    ).resolves.toBeUndefined();
  });

  it('rethrows other errors', async () => {
    const planPeriodNet = jest.fn().mockRejectedValue(new Error('boom'));

    await expect(
      resolvePeriodTotalPriceInCurrency({
        currency: 'USD',
        plan,
        items,
        subscriptionCurrencyPricing: { planPeriodNet } as never,
        providerServerTypesService,
        taxCalculationService,
      }),
    ).rejects.toThrow('boom');
  });
});
