import '@angular/localize/init';

import { exchangeRateFormValid, exchangeRateSearch, formatExchangeRate } from './exchange-rates-page.component';

describe('exchange rates page helpers', () => {
  it('searches by text and adds the codes whose currency name matches', () => {
    expect(exchangeRateSearch(undefined)).toEqual({});
    expect(exchangeRateSearch('  ')).toEqual({});
    expect(exchangeRateSearch('US')).toEqual({ search: 'US' });
    expect(exchangeRateSearch('2026-12')).toEqual({ search: '2026-12' });

    const dollar = exchangeRateSearch('dollar');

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
    expect(exchangeRateFormValid({ currency: ' usd ', rateDate: '2026-12-01', rate: '1.05' })).toBe(true);
    expect(exchangeRateFormValid({ currency: 'EUR', rateDate: '2026-12-01', rate: 1 })).toBe(false);
    expect(exchangeRateFormValid({ currency: 'US', rateDate: '2026-12-01', rate: 1 })).toBe(false);
    expect(exchangeRateFormValid({ currency: 'XYZ', rateDate: '2026-12-01', rate: 1 })).toBe(false);
    expect(exchangeRateFormValid({ currency: 'XAU', rateDate: '2026-12-01', rate: 1 })).toBe(false);
    expect(exchangeRateFormValid({ currency: '', rateDate: '2026-12-01', rate: 1 })).toBe(false);
    expect(exchangeRateFormValid({ currency: 'USD', rateDate: '', rate: 1 })).toBe(false);
    expect(exchangeRateFormValid({ currency: 'USD', rateDate: '2026-12-01', rate: 0 })).toBe(false);
    expect(exchangeRateFormValid({ currency: 'USD', rateDate: '2026-12-01', rate: null })).toBe(false);
  });
});
