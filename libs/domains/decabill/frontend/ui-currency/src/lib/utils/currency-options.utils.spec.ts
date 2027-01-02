import { currencyDisplayName, currencyOptionLabel, knownCurrencyOptions } from './currency-options.utils';

describe('currency options', () => {
  it('labels known codes with their localized name', () => {
    expect(currencyOptionLabel('USD', 'en-US')).toBe('USD US Dollar');
    expect(currencyOptionLabel('eur', 'en-US')).toBe('EUR Euro');
    expect(currencyOptionLabel('XYZ', 'en-US')).toBe('XYZ');
    expect(knownCurrencyOptions('en-US').map((option) => option.code)).toContain('JPY');
    expect(knownCurrencyOptions('en-US').some((option) => option.code === 'XAU')).toBe(false);
  });

  it('uses the code when a name is not known', () => {
    expect(currencyDisplayName('not a code', 'en-US')).toBe('not a code');
  });
});
