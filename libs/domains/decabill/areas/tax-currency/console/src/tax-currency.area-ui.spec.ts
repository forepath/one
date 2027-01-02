import taxCurrency, { createTaxCurrencyRoutes } from './tax-currency.area-ui';

describe('console part of the area tax-currency', () => {
  it('names its settings', () => {
    expect(taxCurrency).toMatchObject({ key: 'tax-currency', kind: 'area' });
    expect(Object.keys(taxCurrency.labels?.settings ?? {})).toEqual([
      'BILLING_DEFAULT_CURRENCY',
      'BILLING_TAX_RATE_STANDARD',
      'BILLING_TAX_RATE_REDUCED',
      'BILLING_OSS_REGISTERED',
      'BILLING_OSS_THRESHOLD_EUR',
      'BILLING_NON_EU_ISSUER_EU_B2B_CHARGE_VAT',
      'BILLING_ACCOUNTING_FX_SOURCE',
      'BILLING_ACCOUNTING_ECB_RATES_URL',
      'BILLING_ACCOUNTING_FX_CRON',
    ]);
    expect(taxCurrency.labels?.settings?.BILLING_DEFAULT_CURRENCY.optionLabel?.('EUR')).toContain('EUR ');
  });

  it('protects the page with the guards of the application', async () => {
    const guard = () => true;
    const [route] = createTaxCurrencyRoutes([guard]);

    expect(route).toMatchObject({ path: 'administration/exchange-rates', canActivate: [guard] });
    await expect(route.loadComponent?.()).resolves.toBeDefined();
  });
});
