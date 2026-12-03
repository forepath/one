import {
  DEFAULT_CURRENCY,
  KNOWN_CURRENCIES,
  KNOWN_CURRENCY_CODES,
  currencyMinorUnits,
  isKnownCurrency,
  normalizeCurrency,
} from './currencies';

describe('known currencies', () => {
  it('lists unique, sorted, upper-case ISO codes including EUR', () => {
    expect(new Set(KNOWN_CURRENCY_CODES).size).toBe(KNOWN_CURRENCY_CODES.length);
    expect([...KNOWN_CURRENCY_CODES]).toEqual([...KNOWN_CURRENCY_CODES].sort());
    expect(KNOWN_CURRENCY_CODES.every((c) => /^[A-Z]{3}$/.test(c))).toBe(true);
    expect(KNOWN_CURRENCY_CODES).toEqual(expect.arrayContaining(['EUR', 'USD', 'GBP', 'CHF', 'JPY']));
    expect(DEFAULT_CURRENCY).toBe('EUR');
  });

  it('excludes funds, metals, SDR and test codes', () => {
    for (const code of ['XAU', 'XAG', 'XDR', 'XTS', 'XXX', 'USN', 'CHE']) {
      expect(isKnownCurrency(code)).toBe(false);
    }
  });

  it('is frozen', () => {
    expect(Object.isFrozen(KNOWN_CURRENCIES)).toBe(true);
    expect(Object.isFrozen(KNOWN_CURRENCIES[0])).toBe(true);
  });

  it('validates exact codes only', () => {
    expect(isKnownCurrency('USD')).toBe(true);
    expect(isKnownCurrency('usd')).toBe(false);
    expect(isKnownCurrency('EURO')).toBe(false);
    expect(isKnownCurrency(undefined)).toBe(false);
  });

  it('normalizes with EUR as the default', () => {
    expect(normalizeCurrency(' usd ')).toBe('USD');
    expect(normalizeCurrency('')).toBe('EUR');
    expect(normalizeCurrency(null)).toBe('EUR');
    expect(normalizeCurrency(undefined, 'CHF')).toBe('CHF');
    expect(normalizeCurrency('xyz')).toBe('XYZ');
  });

  it('knows minor units', () => {
    expect(currencyMinorUnits('EUR')).toBe(2);
    expect(currencyMinorUnits('jpy')).toBe(0);
    expect(currencyMinorUnits('KWD')).toBe(3);
    expect(currencyMinorUnits('ZZZ')).toBe(2);
  });
});
