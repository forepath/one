import { largestUnconvertedPerCurrency } from './fx-unconverted.utils';

describe('largestUnconvertedPerCurrency', () => {
  it('does not count a document twice that is missing in several figures', () => {
    expect(
      largestUnconvertedPerCurrency(
        [
          { currency: 'USD', amount: 100 },
          { currency: 'SEK', amount: 0 },
        ],
        null,
        [
          { currency: 'USD', amount: -250 },
          { currency: 'CHF', amount: 5 },
        ],
      ),
    ).toEqual([
      { currency: 'CHF', amount: 5 },
      { currency: 'USD', amount: -250 },
    ]);
  });
});
