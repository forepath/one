import {
  formatCurrencyAmount,
  minBillableAmount,
  openPositionCurrency,
  roundCurrencyAmount,
} from './currency-amount.utils';

describe('currency-amount.util', () => {
  it('minBillableAmount is one unit of the smallest coin (EUR default 0.01)', () => {
    expect(minBillableAmount()).toBe(0.01);
    expect(minBillableAmount(null)).toBe(0.01);
    expect(minBillableAmount('EUR')).toBe(0.01);
    expect(minBillableAmount('usd')).toBe(0.01);
    expect(minBillableAmount('JPY')).toBe(1);
    expect(minBillableAmount('KWD')).toBe(0.001);
  });

  it('roundCurrencyAmount equals the former EUR rounding and uses the minor units of other currencies', () => {
    for (const value of [0, 1.005, 2.675, 10.125, 19.999, -3.335, 1234.5678]) {
      expect(roundCurrencyAmount(value, 'EUR')).toBe(Math.round(value * 100) / 100);
      expect(roundCurrencyAmount(value)).toBe(Math.round(value * 100) / 100);
    }

    expect(roundCurrencyAmount(1234.5678, 'JPY')).toBe(1235);
    expect(roundCurrencyAmount(1.23456, 'KWD')).toBe(1.235);
  });

  it('formatCurrencyAmount uses the currency decimals', () => {
    expect(formatCurrencyAmount(1, 'EUR')).toBe('1.00');
    expect(formatCurrencyAmount(50, 'JPY')).toBe('50');
    expect(formatCurrencyAmount(1.5, 'KWD')).toBe('1.500');
  });

  it('openPositionCurrency leaves EUR rows to the column default', () => {
    expect(openPositionCurrency()).toEqual({});
    expect(openPositionCurrency('EUR')).toEqual({});
    expect(openPositionCurrency('usd')).toEqual({ currency: 'USD' });
  });
});
