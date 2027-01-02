import { createRateSearch, formatExchangeRate, isValidRate } from './exchange-rate.utils';

describe('exchange rate helpers', () => {
  it('searches by text and adds the codes whose currency name matches', () => {
    expect(createRateSearch(undefined)).toEqual({});
    expect(createRateSearch('  ')).toEqual({});
    expect(createRateSearch('US')).toEqual({ search: 'US' });
    expect(createRateSearch('2026-12')).toEqual({ search: '2026-12' });

    const dollar = createRateSearch('dollar');

    expect(dollar.search).toBe('dollar');
    expect(dollar.searchCodes).toEqual(expect.arrayContaining(['USD', 'AUD', 'CAD']));
    expect(dollar.searchCodes).not.toContain('EUR');
  });

  it('formats rates with four to six decimals', () => {
    expect(formatExchangeRate('1.0512')).toMatch(/^1[.,]0512$/);
    expect(formatExchangeRate(162.123456)).toMatch(/^162[.,]123456$/);
    expect(formatExchangeRate(null)).toBe('-');
    expect(formatExchangeRate('x')).toBe('-');
  });

  it('accepts a known non-EUR currency, a date and a positive rate', () => {
    expect(isValidRate({ currency: ' usd ', rateDate: '2026-12-01', rate: '1.05' })).toBe(true);
    expect(isValidRate({ currency: 'EUR', rateDate: '2026-12-01', rate: 1 })).toBe(false);
    expect(isValidRate({ currency: 'US', rateDate: '2026-12-01', rate: 1 })).toBe(false);
    expect(isValidRate({ currency: 'XYZ', rateDate: '2026-12-01', rate: 1 })).toBe(false);
    expect(isValidRate({ currency: 'XAU', rateDate: '2026-12-01', rate: 1 })).toBe(false);
    expect(isValidRate({ currency: '', rateDate: '2026-12-01', rate: 1 })).toBe(false);
    expect(isValidRate({ currency: 'USD', rateDate: '', rate: 1 })).toBe(false);
    expect(isValidRate({ currency: 'USD', rateDate: '2026-12-01', rate: 0 })).toBe(false);
    expect(isValidRate({ currency: 'USD', rateDate: '2026-12-01', rate: null })).toBe(false);
  });
});
