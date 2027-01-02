import { TaxCategory, TaxMode } from '@decabill/tax-currency-api';

import { TAX_CURRENCY_SETTINGS } from '../constants/tax-currency.settings';

import { TaxRateConfigService } from './tax-rate-config.service';

describe('TaxRateConfigService', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv };
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  it('returns standard rate from env', () => {
    process.env.BILLING_TAX_RATE_STANDARD = '19';
    const service = new TaxRateConfigService(TAX_CURRENCY_SETTINGS.values);

    expect(service.resolveRate(TaxCategory.STANDARD)).toBe(19);
  });

  it('returns reduced rate from env', () => {
    process.env.BILLING_TAX_RATE_REDUCED = '7';
    const service = new TaxRateConfigService(TAX_CURRENCY_SETTINGS.values);

    expect(service.resolveRate(TaxCategory.REDUCED)).toBe(7);
  });

  it('falls back when env is invalid', () => {
    process.env.BILLING_TAX_RATE_STANDARD = 'invalid';
    const service = new TaxRateConfigService(TAX_CURRENCY_SETTINGS.values);

    expect(service.resolveRate(TaxCategory.STANDARD)).toBe(19);
  });

  it.each([
    [TaxMode.EU_REVERSE_CHARGE, false, 0],
    [TaxMode.NON_EU_ISSUER_EU_B2B, false, 0],
    [TaxMode.NON_EU_ISSUER_EU_B2B, true, 20],
    [TaxMode.EU_B2C_OSS, false, 20],
  ])('charges for %s (forced: %s) %s percent', (taxMode, forceChargeNonEuIssuerEuB2b, expected) => {
    const service = new TaxRateConfigService(TAX_CURRENCY_SETTINGS.values);

    expect(
      service.resolveRate({
        countryCode: 'FR',
        taxCategory: TaxCategory.STANDARD,
        taxMode,
        forceChargeNonEuIssuerEuB2b,
      }),
    ).toBe(expected);
  });
});
