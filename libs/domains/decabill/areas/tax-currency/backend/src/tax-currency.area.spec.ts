import {
  CATALOG_PRICES,
  CATALOG_PRICE_VIEWS,
  CURRENCY_PRICING,
  EUR_LIMITS,
  EXCHANGE_RATES,
  OSS_THRESHOLD,
  TAX_CALCULATION,
  TAX_CONTEXT,
  VAT_IDS,
} from '@decabill/tax-currency-api';

import taxCurrency from './tax-currency.area';

describe('the area for taxes and currencies', () => {
  it('offers one interface per subject', () => {
    expect(taxCurrency.key).toBe('tax-currency');
    expect(taxCurrency.provides?.map(({ token }) => token)).toEqual([
      EXCHANGE_RATES,
      TAX_CALCULATION,
      TAX_CONTEXT,
      OSS_THRESHOLD,
      VAT_IDS,
      CATALOG_PRICES,
      CURRENCY_PRICING,
      CATALOG_PRICE_VIEWS,
      EUR_LIMITS,
    ]);
  });

  it('keeps the names of its events, job and permission', () => {
    expect(taxCurrency.events?.map(({ type }) => type)).toEqual([
      'vat_id.validation_succeeded',
      'vat_id.validation_failed',
      'vat_id.validation_pending',
      'vat_id.validation_unavailable',
      'oss.threshold_exceeded',
    ]);
    expect(taxCurrency.queueJobs?.map(({ name }) => name)).toEqual(['accounting-fx-rates']);
    expect(taxCurrency.scopes).toEqual(['exchange_rates:admin']);
  });

  it('shows staff a message only for the threshold', () => {
    expect(taxCurrency.events?.filter(({ notice }) => notice)).toEqual([
      expect.objectContaining({
        type: 'oss.threshold_exceeded',
        notice: {
          audience: 'staff',
          severity: 'warning',
          params: ['calendarYear', 'crossBorderB2cNetTotal', 'thresholdEur'],
        },
      }),
    ]);
  });
});
