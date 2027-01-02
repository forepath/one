import { catalogPriceRows, catalogPricesPayload } from './currency-prices.utils';

describe('prices in other currencies', () => {
  it('turns stored prices into rows', () => {
    expect(catalogPriceRows([{ currency: 'USD', amount: 12.5 }])).toEqual([{ currency: 'USD', amount: '12.5' }]);
    expect(catalogPriceRows(undefined)).toEqual([]);
  });

  it('leaves out the base currency and empty, invalid and repeated rows', () => {
    expect(
      catalogPricesPayload([
        { currency: 'usd', amount: '12,50' },
        { currency: 'USD', amount: '99' },
        { currency: 'EUR', amount: '10' },
        { currency: 'CHF', amount: '' },
        { currency: 'GBP', amount: 'x' },
      ]),
    ).toEqual([{ currency: 'USD', amount: 12.5 }]);
    expect(catalogPricesPayload(null)).toEqual([]);
  });
});
