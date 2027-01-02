import { normalizeSettingValue } from '@forepath/shared/backend/util-settings-overrides';

import { TAX_CURRENCY_SETTINGS } from './tax-currency.settings';

describe('TAX_CURRENCY_SETTINGS', () => {
  const before = process.env;
  const { values } = TAX_CURRENCY_SETTINGS;

  beforeEach(() => {
    process.env = { ...before };
  });

  afterAll(() => {
    process.env = before;
  });

  it.each([
    [undefined, 19],
    ['', 19],
    ['invalid', 19],
    ['-1', 19],
    ['0', 0],
    [' 8.1 ', 8.1],
    ['120', 120],
  ])('reads the standard rate "%s" as %s', (raw, expected) => {
    if (raw === undefined) delete process.env.BILLING_TAX_RATE_STANDARD;
    else process.env.BILLING_TAX_RATE_STANDARD = raw;

    expect(values.standardRate).toBe(expected);
  });

  it.each([
    ['TRUE', true],
    ['1', true],
    ['yes', false],
    ['', false],
  ])('reads the switch "%s" as %s', (raw, expected) => {
    process.env.BILLING_OSS_REGISTERED = raw;

    expect(values.ossRegistered).toBe(expected);
  });

  it.each([
    ['12500', 12_500],
    ['0', 10_000],
    ['not-a-number', 10_000],
  ])('reads the threshold "%s" as %s', (raw, expected) => {
    process.env.BILLING_OSS_THRESHOLD_EUR = raw;

    expect(values.ossThresholdEur).toBe(expected);
  });

  it('fetches rates only from an HTTPS address, and from the bank for anything unknown', () => {
    process.env.BILLING_ACCOUNTING_ECB_RATES_URL = 'http://evil.example/feed';
    process.env.BILLING_ACCOUNTING_FX_SOURCE = 'other';
    expect(values.ecbRatesUrl).toBe('https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml');
    expect(values.fxSource).toBe('ecb');

    process.env.BILLING_ACCOUNTING_ECB_RATES_URL = 'https://ecb.example:8443/feed';
    process.env.BILLING_ACCOUNTING_FX_SOURCE = ' Manual ';
    expect(values.ecbRatesUrl).toBe('https://ecb.example:8443/feed');
    expect(values.fxSource).toBe('manual');
  });

  it('offers only known currencies, with EUR as the default', () => {
    const definition = TAX_CURRENCY_SETTINGS.definitions.find(({ key }) => key === 'BILLING_DEFAULT_CURRENCY');

    if (!definition) throw new Error('BILLING_DEFAULT_CURRENCY missing');

    expect(definition).toMatchObject({ type: 'enum', defaultValue: 'EUR' });
    expect(normalizeSettingValue(definition, ' usd ')).toBe('USD');
    expect(() => normalizeSettingValue(definition, 'XAU')).toThrow();
  });
});
