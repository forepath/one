import type { FxRate } from '@decabill/tax-currency-api';

import { createFxBatch } from './fx-batch.utils';

describe('createFxBatch', () => {
  const rates: Record<string, number> = { USD: 1.08 };
  const findRate = jest.fn(
    async (currency: string, rateDate: string): Promise<FxRate | null> =>
      rates[currency] ? { rate: rates[currency], rateDate, source: 'ecb' } : null,
  );

  beforeEach(() => findRate.mockClear());

  it('needs no rate for its own currency, for no currency and for nothing', async () => {
    const batch = createFxBatch('EUR', findRate);

    await expect(batch.convert(10.006, ' eur ', '2026-03-06')).resolves.toBe(10.01);
    await expect(batch.convert(5, null, '2026-03-06')).resolves.toBe(5);
    await expect(batch.convert(0, 'USD', '2026-03-06')).resolves.toBe(0);
    expect(findRate).not.toHaveBeenCalled();
  });

  it('looks up a rate once per currency and day, also at the same time', async () => {
    const batch = createFxBatch('EUR', findRate);

    await expect(
      Promise.all([batch.convert(108, 'USD', '2026-03-06'), batch.convert(54, 'usd', '2026-03-06')]),
    ).resolves.toEqual([100, 50]);
    await batch.convert(1, 'USD', '2026-03-07');
    expect(findRate).toHaveBeenCalledTimes(2);
  });

  it('leaves out what it cannot convert, by currency', async () => {
    const batch = createFxBatch('EUR', findRate);

    await expect(
      batch.sum([
        { amount: '108', currency: 'USD', date: '2026-03-06' },
        { amount: 50, currency: 'SEK', date: '2026-03-06' },
        { amount: 20, currency: 'JPY', date: '2026-03-06' },
        { amount: -20, currency: 'JPY', date: '2026-03-07' },
        { amount: 7, currency: 'GBP', date: '2026-03-06' },
        { amount: null, currency: 'NOK', date: '2026-03-06' },
      ]),
    ).resolves.toBe(100);
    expect(batch.unconverted()).toEqual([
      { currency: 'GBP', amount: 7 },
      { currency: 'SEK', amount: 50 },
    ]);
  });
});
