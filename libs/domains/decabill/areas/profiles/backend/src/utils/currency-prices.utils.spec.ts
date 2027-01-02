import { isSameCurrencyPrices } from './currency-prices.utils';

describe('isSameCurrencyPrices', () => {
  const chf = { currency: 'CHF', amount: 52 };
  const usd = { currency: 'USD', amount: 60 };

  it('ignores the order and how a number is written', () => {
    expect(isSameCurrencyPrices([chf, usd], [{ currency: 'usd', amount: '60.00' as never }, chf])).toBe(true);
    expect(isSameCurrencyPrices([chf], [usd])).toBe(false);
    expect(isSameCurrencyPrices([chf], [])).toBe(false);
  });
});
