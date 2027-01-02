import { CatalogPriceTargetType } from '@decabill/tax-currency-api';
import { CurrencyPriceUnavailableException } from '@forepath/decabill/backend/util-contributor-host';
import { BadRequestException } from '@nestjs/common';

import { CurrencyPricingService } from './currency-pricing.service';

describe('CurrencyPricingService', () => {
  const catalogPrices = { listForTargets: jest.fn() };
  const fx = { findRate: jest.fn() };
  const service = new CurrencyPricingService(catalogPrices as never, fx as never);

  beforeEach(() => {
    jest.clearAllMocks();
    catalogPrices.listForTargets.mockResolvedValue([]);
    fx.findRate.mockResolvedValue(null);
  });

  describe('EUR identity', () => {
    it.each([['EUR'], ['eur'], [' EUR '], [''], [null], [undefined]])(
      'returns the EUR amount unchanged for %p without touching the database or rates',
      async (currency) => {
        await expect(
          service.price(CatalogPriceTargetType.SERVICE_PLAN, 'plan-1', 19.999, currency as string | null),
        ).resolves.toEqual({ amount: 19.999, currency: 'EUR', source: 'eur' });
        expect(catalogPrices.listForTargets).not.toHaveBeenCalled();
        expect(fx.findRate).not.toHaveBeenCalled();
      },
    );

    it('keeps EUR list prices unchanged in order', async () => {
      await expect(
        service.priceMany(
          CatalogPriceTargetType.ADDON,
          [
            { targetId: 'a', eurAmount: 1.2345 },
            { targetId: null, eurAmount: 7 },
          ],
          'EUR',
        ),
      ).resolves.toEqual([
        { amount: 1.2345, currency: 'EUR', source: 'eur' },
        { amount: 7, currency: 'EUR', source: 'eur' },
      ]);
      expect(fx.findRate).not.toHaveBeenCalled();
    });

    it('deriveFromEur returns EUR amounts unchanged', async () => {
      await expect(service.deriveFromEur(0.5, 'EUR')).resolves.toEqual({ amount: 0.5, currency: 'EUR', source: 'eur' });
      expect(fx.findRate).not.toHaveBeenCalled();
    });
  });

  describe('explicit prices', () => {
    it('wins over the derived price and needs no rate', async () => {
      catalogPrices.listForTargets.mockResolvedValue([{ targetId: 'plan-1', currency: 'USD', amount: '21.5000' }]);

      await expect(
        service.price(CatalogPriceTargetType.SERVICE_PLAN, 'plan-1', 19.99, 'usd', { date: '2026-03-06' }),
      ).resolves.toEqual({ amount: 21.5, currency: 'USD', source: 'explicit' });
      expect(catalogPrices.listForTargets).toHaveBeenCalledWith(
        CatalogPriceTargetType.SERVICE_PLAN,
        ['plan-1'],
        'USD',
        undefined,
      );
      expect(fx.findRate).not.toHaveBeenCalled();
    });

    it('mixes explicit and derived prices in a batch with a single rate lookup', async () => {
      catalogPrices.listForTargets.mockResolvedValue([{ targetId: 'b', currency: 'USD', amount: '5.0000' }]);
      fx.findRate.mockResolvedValue({ rate: 1.08, rateDate: '2026-03-06', source: 'ecb' });

      const result = await service.priceMany(
        CatalogPriceTargetType.ADDON,
        [
          { targetId: 'a', eurAmount: 10 },
          { targetId: 'b', eurAmount: 4 },
          { targetId: 'c', eurAmount: 3.33 },
        ],
        'USD',
        { date: '2026-03-07' },
      );

      expect(result).toEqual([
        { amount: 10.8, currency: 'USD', source: 'derived', rate: 1.08, rateDate: '2026-03-06' },
        { amount: 5, currency: 'USD', source: 'explicit' },
        { amount: 3.6, currency: 'USD', source: 'derived', rate: 1.08, rateDate: '2026-03-06' },
      ]);
      expect(fx.findRate).toHaveBeenCalledTimes(1);
      expect(fx.findRate).toHaveBeenCalledWith('USD', '2026-03-07', 'EUR', undefined);
    });
  });

  describe('derived prices', () => {
    it('converts EUR → currency (units of currency per EUR) and rounds JPY to whole yen', async () => {
      fx.findRate.mockResolvedValue({ rate: 161.52, rateDate: '2026-03-06', source: 'ecb' });

      await expect(
        service.price(CatalogPriceTargetType.SERVICE_PLAN, 'plan-1', 19.99, 'JPY', { date: '2026-03-06' }),
      ).resolves.toEqual({ amount: 3229, currency: 'JPY', source: 'derived', rate: 161.52, rateDate: '2026-03-06' });
    });

    it('rounds KWD to three decimals', async () => {
      fx.findRate.mockResolvedValue({ rate: 0.33157, rateDate: '2026-03-06', source: 'ecb' });

      await expect(
        service.price(CatalogPriceTargetType.PROMOTION, 'promo-1', 10, 'KWD', { date: '2026-03-06' }),
      ).resolves.toMatchObject({ amount: 3.316, currency: 'KWD', source: 'derived' });
    });

    it('keeps two more places for meter unit prices', async () => {
      fx.findRate.mockResolvedValue({ rate: 1.0823, rateDate: '2026-03-06', source: 'ecb' });

      await expect(
        service.price(CatalogPriceTargetType.METER, 'meter-1', 0.0123, 'USD', { date: '2026-03-06' }),
      ).resolves.toMatchObject({ amount: 0.0133 });
    });

    it('skips the explicit lookup for ad-hoc amounts without a target id', async () => {
      fx.findRate.mockResolvedValue({ rate: 1.1, rateDate: '2026-03-06', source: 'ecb' });

      await expect(
        service.price(CatalogPriceTargetType.SERVICE_PLAN, null, 10, 'USD', { date: '2026-03-06' }),
      ).resolves.toMatchObject({ amount: 11, source: 'derived' });
      expect(catalogPrices.listForTargets).toHaveBeenCalledWith(
        CatalogPriceTargetType.SERVICE_PLAN,
        [],
        'USD',
        undefined,
      );
    });

    it('accepts a Date and looks the rate up on that booking date', async () => {
      fx.findRate.mockResolvedValue({ rate: 1.1, rateDate: '2026-03-06', source: 'ecb' });

      await service.price(CatalogPriceTargetType.ADDON, 'a', 1, 'USD', { date: new Date('2026-03-06T10:00:00Z') });

      expect(fx.findRate).toHaveBeenCalledWith('USD', '2026-03-06', 'EUR', undefined);
    });
  });

  describe('missing rate', () => {
    it('throws CurrencyPriceUnavailableException (400) instead of falling back to EUR', async () => {
      const call = service.price(CatalogPriceTargetType.SERVICE_PLAN, 'plan-1', 19.99, 'USD', { date: '2026-03-06' });

      await expect(call).rejects.toBeInstanceOf(CurrencyPriceUnavailableException);
      await expect(
        service.price(CatalogPriceTargetType.SERVICE_PLAN, 'plan-1', 19.99, 'USD', { date: '2026-03-06' }),
      ).rejects.toBeInstanceOf(BadRequestException);
      await expect(
        service.price(CatalogPriceTargetType.SERVICE_PLAN, 'plan-1', 19.99, 'USD', { date: '2026-03-06' }),
      ).rejects.toMatchObject({ currency: 'USD', date: '2026-03-06' });
    });

    it('returns null entries with allowMissing (explicit prices still returned)', async () => {
      catalogPrices.listForTargets.mockResolvedValue([{ targetId: 'b', currency: 'USD', amount: '5' }]);

      await expect(
        service.priceMany(
          CatalogPriceTargetType.ADDON,
          [
            { targetId: 'a', eurAmount: 10 },
            { targetId: 'b', eurAmount: 4 },
          ],
          'USD',
          { allowMissing: true },
        ),
      ).resolves.toEqual([null, { amount: 5, currency: 'USD', source: 'explicit' }]);
    });

    it('deriveFromEur throws as well', async () => {
      await expect(service.deriveFromEur(0.5, 'USD', { date: '2026-03-06' })).rejects.toBeInstanceOf(
        CurrencyPriceUnavailableException,
      );
    });
  });

  it('deriveFromEur rounds to the currency minor units by default', async () => {
    fx.findRate.mockResolvedValue({ rate: 161.52, rateDate: '2026-03-06', source: 'ecb' });

    await expect(service.deriveFromEur(0.5, 'JPY', { date: '2026-03-06' })).resolves.toMatchObject({ amount: 81 });
  });

  describe('convert', () => {
    it('converts between two currencies at the cross rate and rounds to the target decimals', async () => {
      fx.findRate.mockResolvedValue({ rate: 1.0839, rateDate: '2026-12-07', source: 'ecb' });

      await expect(
        service.convert(99.99, 'eur', 'USD', CatalogPriceTargetType.INVENTORY_ARTICLE, { date: '2026-12-07' }),
      ).resolves.toEqual(expect.objectContaining({ amount: 108.38, currency: 'USD', source: 'derived', rate: 1.0839 }));
      expect(fx.findRate).toHaveBeenCalledWith('USD', '2026-12-07', 'EUR', undefined);
    });

    it('returns the same currency unchanged and throws without a rate', async () => {
      await expect(service.convert(5, 'USD', 'usd', CatalogPriceTargetType.INVENTORY_ARTICLE)).resolves.toEqual(
        expect.objectContaining({ amount: 5, currency: 'USD' }),
      );

      fx.findRate.mockResolvedValue(null);
      await expect(
        service.convert(5, 'USD', 'EUR', CatalogPriceTargetType.SERVICE_PLAN, { date: '2026-12-07' }),
      ).rejects.toBeInstanceOf(CurrencyPriceUnavailableException);
    });
  });
});
