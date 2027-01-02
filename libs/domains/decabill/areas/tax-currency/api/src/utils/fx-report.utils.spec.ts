import { fxConvertSql, maxUnconverted, mergeUnconverted, roundFxAmount, toUnconverted } from './fx-report.utils';

describe('fx report helpers', () => {
  it('converts in the query, into a named or positional currency', () => {
    expect(fxConvertSql('i.total', 'i.currency', 'i.issued_at')).toBe(
      'billing_fx_convert(i.total, i.currency, CAST(:fxTarget AS text), i.issued_at)',
    );
    expect(fxConvertSql('total', 'currency', 'now()', '$2')).toContain('CAST($2 AS text)');
  });

  it.each([
    [10.006, 10.01],
    [-10.006, -10.01],
    [0, 0],
  ])('rounds %s to %s', (value, expected) => expect(roundFxAmount(value)).toBe(expected));

  it('reads rows of a query as a sorted list without zero amounts', () => {
    expect(
      toUnconverted([
        { currency: 'usd', amount: '10.5' },
        { currency: 'CHF', amount: 3 },
        { currency: null, amount: 5 },
        { currency: 'GBP', amount: null },
      ]),
    ).toEqual([
      { currency: 'CHF', amount: 3 },
      { currency: 'USD', amount: 10.5 },
    ]);
    expect(toUnconverted(null)).toEqual([]);
  });

  it('adds up lists per currency', () => {
    expect(mergeUnconverted([{ currency: 'USD', amount: 1 }], null, [{ currency: ' usd ', amount: 2 }])).toEqual([
      { currency: 'USD', amount: 3 },
    ]);
  });

  it('takes the largest amount per currency when figures share documents', () => {
    expect(
      maxUnconverted([{ currency: 'USD', amount: 5 }], undefined, [
        { currency: 'USD', amount: -8 },
        { currency: 'CHF', amount: 1 },
      ]),
    ).toEqual([
      { currency: 'CHF', amount: 1 },
      { currency: 'USD', amount: -8 },
    ]);
  });
});
