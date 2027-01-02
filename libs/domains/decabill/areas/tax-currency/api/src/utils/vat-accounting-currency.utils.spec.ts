import { vatAccountingCurrency } from './vat-accounting-currency.utils';

describe('vatAccountingCurrency', () => {
  it.each([
    [' de ', 'EUR'],
    ['PL', 'PLN'],
    ['XX', null],
    [null, null],
  ])('of "%s" is %s', (country, expected) => expect(vatAccountingCurrency(country)).toBe(expected));
});
