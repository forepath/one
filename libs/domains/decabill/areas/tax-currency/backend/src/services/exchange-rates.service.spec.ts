import { BadRequestException } from '@nestjs/common';

import { ExchangeRatesRepository } from '../repositories/exchange-rates.repository';

import { ExchangeRatesService } from './exchange-rates.service';

interface Rate {
  currency: string;
  rateDate: string;
  rate: string;
  source: 'ecb' | 'manual';
}

describe('ExchangeRatesService', () => {
  let rates: Rate[];
  const settings = { functionalCurrency: 'EUR', fxSource: 'ecb' };
  const query = jest.fn(async (_sql: string, _params?: unknown[]) => [] as unknown[]);
  const repo = {
    query,
    find: jest.fn(async ({ where, take }: { where: { currency: string; rateDate: { value: string } }; take: number }) =>
      rates
        .filter((r) => r.currency === where.currency && r.rateDate <= where.rateDate.value)
        .sort((a, b) => b.rateDate.localeCompare(a.rateDate))
        .slice(0, take),
    ),
    findOneOrFail: jest.fn(
      async ({ where }: { where: Partial<Rate> }) =>
        rates.find(
          (r) => r.currency === where.currency && r.rateDate === where.rateDate && r.source === where.source,
        ) ?? null,
    ),
  };
  const ecb = { fetchRates: jest.fn() };
  const notices = { announceChange: jest.fn() };
  const service = new ExchangeRatesService(
    new ExchangeRatesRepository(repo as never),
    ecb as never,
    notices as never,
    { functionalCurrency: () => settings.functionalCurrency } as never,
    settings as never,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    settings.functionalCurrency = 'EUR';
    settings.fxSource = 'ecb';
    rates = [
      { currency: 'USD', rateDate: '2026-03-05', rate: '1.07500000', source: 'ecb' },
      // Friday before the weekend
      { currency: 'USD', rateDate: '2026-03-06', rate: '1.08000000', source: 'ecb' },
      { currency: 'CHF', rateDate: '2026-03-06', rate: '0.95000000', source: 'ecb' },
    ];
  });

  describe('convert', () => {
    it('returns rate 1 for the functional currency (case-insensitive) without a lookup', async () => {
      await expect(service.convert(123.45, 'eur', '2026-03-08')).resolves.toEqual({
        rate: 1,
        functionalAmount: 123.45,
        rateDate: '2026-03-08',
        source: 'identity',
      });
      expect(repo.find).not.toHaveBeenCalled();
    });

    it('uses the rate of the booking date', async () => {
      await expect(service.convert(107.5, 'usd', '2026-03-05')).resolves.toEqual({
        rate: 1.075,
        functionalAmount: 100,
        rateDate: '2026-03-05',
        source: 'ecb',
      });
    });

    it('falls back to the previous business day on weekends', async () => {
      // 2026-03-08 is a Sunday: Friday's rate applies.
      const result = await service.convert(108, 'USD', '2026-03-08');

      expect(result).toEqual({ rate: 1.08, functionalAmount: 100, rateDate: '2026-03-06', source: 'ecb' });
    });

    it('prefers a manual rate over the ECB rate of the same day', async () => {
      rates.push({ currency: 'USD', rateDate: '2026-03-06', rate: '1.20000000', source: 'manual' });

      await expect(service.convert(120, 'USD', '2026-03-06')).resolves.toEqual(
        expect.objectContaining({ rate: 1.2, functionalAmount: 100, source: 'manual' }),
      );
    });

    it('throws when no rate exists or the latest one is older than 14 days', async () => {
      await expect(service.convert(10, 'JPY', '2026-03-06')).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.convert(10, 'USD', '2026-03-21')).rejects.toThrow(
        'No exchange rate for USD on or before 2026-03-21',
      );
      // Exactly 14 days old is still accepted.
      await expect(service.convert(10.8, 'USD', '2026-03-20')).resolves.toEqual(
        expect.objectContaining({ rateDate: '2026-03-06' }),
      );
    });

    it('computes cross rates over EUR for a non-EUR functional currency', async () => {
      settings.functionalCurrency = 'CHF';

      const result = await service.convert(108, 'USD', '2026-03-06');

      // 1.08 USD/EUR ÷ 0.95 CHF/EUR = 1.13684211 USD per CHF
      expect(result.rate).toBe(1.13684211);
      expect(result.functionalAmount).toBe(95);
      // EUR itself converts with the inverse CHF rate.
      await expect(service.getRate('EUR', '2026-03-06')).resolves.toEqual({
        rate: 1.05263158,
        rateDate: '2026-03-06',
        source: 'ecb',
      });
    });
  });

  describe('findRate / batch (reports: never throw)', () => {
    it('returns null instead of throwing when no current rate exists', async () => {
      await expect(service.findRate('USD', '2026-04-30')).resolves.toBeNull();
      await expect(service.findRate('XYZ', '2026-03-06')).resolves.toBeNull();
    });

    it('converts into another target currency over EUR', async () => {
      const rate = await service.findRate('USD', '2026-03-06', 'CHF');

      // 1.08 USD per EUR / 0.95 CHF per EUR = USD per CHF
      expect(rate?.rate).toBeCloseTo(1.08 / 0.95, 6);
    });

    it('sums converted amounts and lists what it could not convert per currency', async () => {
      const batch = service.batch();

      await expect(
        batch.sum([
          { amount: 100, currency: 'EUR', date: '2026-03-06' },
          { amount: 108, currency: 'usd', date: '2026-03-06' },
          { amount: 50, currency: 'JPY', date: '2026-03-06' },
          { amount: '-25', currency: 'JPY', date: '2026-03-06' },
        ]),
      ).resolves.toBe(200);
      expect(batch.currency).toBe('EUR');
      expect(batch.unconverted()).toEqual([{ currency: 'JPY', amount: 25 }]);
      // One lookup per currency and date.
      expect(repo.find).toHaveBeenCalledTimes(2);
    });
  });

  describe('manual rates', () => {
    it('rejects EUR, malformed codes and non-positive rates', async () => {
      await expect(service.setManualRate('eur', '2026-03-06', 1, null)).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.setManualRate('US', '2026-03-06', 1, null)).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.setManualRate('USD', '2026-03-06', 0, null)).rejects.toThrow(
        'Rate must be a positive number',
      );
      await expect(service.setManualRate('USD', '2026-03-06', Number.NaN, null)).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(query).not.toHaveBeenCalled();
    });

    it('upserts the manual rate for the date', async () => {
      rates.push({ currency: 'USD', rateDate: '2026-03-06', rate: '1.1', source: 'manual' });

      await expect(service.setManualRate('usd', '2026-03-06', 1.1, 'admin')).resolves.toEqual(
        expect.objectContaining({ source: 'manual' }),
      );
      expect(query).toHaveBeenCalledWith(
        expect.stringContaining('ON CONFLICT (currency, rate_date, source) DO UPDATE'),
        ['USD', '2026-03-06', 1.1, 'admin'],
      );
      expect(notices.announceChange).toHaveBeenCalledTimes(1);
    });
  });

  describe('fetchEcbRates', () => {
    const fetched = [
      { currency: 'USD', date: '2026-03-06', rate: 1.08 },
      { currency: 'GBP', date: '2026-03-06', rate: 0.8412 },
    ];
    const upserts = () => query.mock.calls.filter(([sql]) => sql.includes('INSERT'));

    beforeEach(() => ecb.fetchRates.mockReset());

    it('does nothing when the rates are only set by hand', async () => {
      settings.fxSource = 'manual';

      await expect(service.fetchEcbRates()).resolves.toBe(0);
      expect(ecb.fetchRates).not.toHaveBeenCalled();
    });

    it.each([
      ['the first time', null, true],
      ['later', '2026-03-05', false],
    ])('stores the rates and tells the consoles, %s', async (_when, latest, withHistory) => {
      query.mockResolvedValueOnce([{ latest }]);
      ecb.fetchRates.mockResolvedValue(fetched);

      await expect(service.fetchEcbRates()).resolves.toBe(2);
      expect(ecb.fetchRates).toHaveBeenCalledWith(withHistory);
      expect(upserts()).toHaveLength(2);
      expect(notices.announceChange).toHaveBeenCalledTimes(1);
    });

    it('stores nothing when the feed fails', async () => {
      ecb.fetchRates.mockRejectedValue(new Error('ECB feed too large'));

      await expect(service.fetchEcbRates()).rejects.toThrow('ECB feed too large');
      expect(upserts()).toHaveLength(0);
      expect(notices.announceChange).not.toHaveBeenCalled();
    });
  });
});
