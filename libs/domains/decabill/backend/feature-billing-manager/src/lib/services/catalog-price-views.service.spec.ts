import { BadRequestException } from '@nestjs/common';

import { CatalogPriceTargetType } from '../constants/catalog-price.constants';
import { CatalogPricePreviewQueryDto } from '../dto/catalog-price.dto';

import { CatalogPriceViewsService, sameCatalogPrices } from './catalog-price-views.service';
import { CatalogPricesService } from './catalog-prices.service';
import { CurrencyPricingService } from './currency-pricing.service';

jest.mock('@forepath/decabill/backend/util-tenant-query', () => ({ getRequiredTenantId: () => 'tenant-a' }));

describe('CatalogPriceViewsService', () => {
  const dataSource = { query: jest.fn() };
  const catalogPricesRepository = { findForTargets: jest.fn() };
  const fx = { findRate: jest.fn() };
  const catalogPrices = new CatalogPricesService(catalogPricesRepository as never, dataSource as never);
  const currencyPricing = new CurrencyPricingService(catalogPricesRepository as never, fx as never);
  const customerCurrency = { tenantDefaultCurrency: jest.fn() };
  const service = new CatalogPriceViewsService(
    dataSource as never,
    catalogPrices,
    currencyPricing,
    customerCurrency as never,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    dataSource.query.mockResolvedValue([]);
    catalogPricesRepository.findForTargets.mockResolvedValue([]);
    fx.findRate.mockResolvedValue(null);
    customerCurrency.tenantDefaultCurrency.mockReturnValue('EUR');
  });

  describe('EUR-only tenants', () => {
    it('return empty price lists without any rate lookup', async () => {
      const views = await service.forTargets(CatalogPriceTargetType.SERVICE_PLAN, [
        { targetId: 'plan-1', eurAmount: 10 },
        { targetId: 'plan-2', eurAmount: 20 },
      ]);

      expect(views.get('plan-1')).toEqual({ prices: [], currencyPrices: [] });
      expect(views.get('plan-2')).toEqual({ prices: [], currencyPrices: [] });
      expect(fx.findRate).not.toHaveBeenCalled();
    });

    it('preview is empty without currencies in use or requested', async () => {
      await expect(service.preview(CatalogPriceTargetType.METER, 1)).resolves.toEqual([]);
      expect(fx.findRate).not.toHaveBeenCalled();
    });
  });

  it('currencies in use: tenant default plus customer currencies of the tenant, never EUR or unknown codes', async () => {
    customerCurrency.tenantDefaultCurrency.mockReturnValue('CHF');
    dataSource.query.mockResolvedValue([{ currency: 'USD' }, { currency: 'eur' }, { currency: 'XXX' }]);

    await expect(service.currenciesInUse()).resolves.toEqual(['CHF', 'USD']);
    expect(dataSource.query).toHaveBeenCalledWith(expect.stringContaining('u.tenant_id = $1'), ['tenant-a']);
  });

  it('shows explicit prices and derives the others per currency (null when no rate exists)', async () => {
    dataSource.query.mockResolvedValue([{ currency: 'GBP' }, { currency: 'JPY' }]);
    catalogPricesRepository.findForTargets.mockImplementation(async (_type, _ids, currency?: string) =>
      [{ targetId: 'plan-1', currency: 'USD', amount: '15.0000' }].filter(
        (row) => !currency || row.currency === currency,
      ),
    );
    fx.findRate.mockImplementation(async (currency: string) =>
      currency === 'GBP' ? { rate: 0.85, rateDate: '2026-12-02', source: 'ecb' } : null,
    );

    const views = await service.forTargets(CatalogPriceTargetType.SERVICE_PLAN, [
      { targetId: 'plan-1', eurAmount: 10 },
      { targetId: 'plan-2', eurAmount: 20 },
    ]);

    expect(views.get('plan-1')).toEqual({
      prices: [{ currency: 'USD', amount: 15 }],
      currencyPrices: [
        { currency: 'GBP', amount: 8.5, source: 'derived', rate: 0.85, rateDate: '2026-12-02' },
        { currency: 'JPY', amount: null, source: null },
        { currency: 'USD', amount: 15, source: 'explicit' },
      ],
    });
    // plan-2 has no USD price: derived, but no USD rate either.
    expect(views.get('plan-2')?.currencyPrices).toEqual([
      { currency: 'GBP', amount: 17, source: 'derived', rate: 0.85, rateDate: '2026-12-02' },
      { currency: 'JPY', amount: null, source: null },
      { currency: 'USD', amount: null, source: null },
    ]);
  });

  it('items without an EUR price get their explicit prices but no effective prices', async () => {
    catalogPricesRepository.findForTargets.mockResolvedValue([{ targetId: 'addon-1', currency: 'USD', amount: '3' }]);

    const views = await service.forTarget(CatalogPriceTargetType.ADDON, 'addon-1', null);

    expect(views).toEqual({ prices: [{ currency: 'USD', amount: 3 }], currencyPrices: [] });
  });

  it('preview adds requested currencies to those in use and lets explicit prices of the target win', async () => {
    customerCurrency.tenantDefaultCurrency.mockReturnValue('CHF');
    catalogPricesRepository.findForTargets.mockImplementation(async (_type, ids: string[], currency?: string) =>
      ids.includes('meter-1') && currency === 'USD' ? [{ targetId: 'meter-1', currency: 'USD', amount: '0.0250' }] : [],
    );
    fx.findRate.mockResolvedValue({ rate: 0.93, rateDate: '2026-12-02', source: 'ecb' });

    await expect(
      service.preview(CatalogPriceTargetType.METER, 0.0123, ['usd', 'EUR', 'XXX'], 'meter-1'),
    ).resolves.toEqual([
      { currency: 'CHF', amount: 0.0114, source: 'derived', rate: 0.93, rateDate: '2026-12-02' },
      { currency: 'USD', amount: 0.025, source: 'explicit' },
    ]);
  });

  describe('validateInput', () => {
    it('normalizes known currencies and rejects EUR, unknown codes, duplicates and too many decimals', () => {
      expect(service.validateInput(CatalogPriceTargetType.ADDON, [{ currency: 'usd', amount: 4.5 }])).toEqual([
        { currency: 'USD', amount: 4.5 },
      ]);
      expect(service.validateInput(CatalogPriceTargetType.ADDON, undefined)).toEqual([]);
      expect(() => service.validateInput(CatalogPriceTargetType.ADDON, [{ currency: 'EUR', amount: 1 }])).toThrow(
        BadRequestException,
      );
      expect(() => service.validateInput(CatalogPriceTargetType.ADDON, [{ currency: 'XXX', amount: 1 }])).toThrow(
        BadRequestException,
      );
      expect(() =>
        service.validateInput(CatalogPriceTargetType.ADDON, [
          { currency: 'USD', amount: 1 },
          { currency: 'usd', amount: 2 },
        ]),
      ).toThrow(/more than once/);
      expect(() => service.validateInput(CatalogPriceTargetType.ADDON, [{ currency: 'JPY', amount: 1.5 }])).toThrow(
        /decimal/,
      );
    });
  });

  describe('save / delete', () => {
    it('leaves prices alone when the payload has none, replaces them otherwise', async () => {
      const replaceAll = jest.spyOn(catalogPrices, 'replaceAll').mockResolvedValue([]);

      await service.save(CatalogPriceTargetType.ADDON, 'addon-1', undefined);
      expect(replaceAll).not.toHaveBeenCalled();

      await service.save(CatalogPriceTargetType.ADDON, 'addon-1', [{ currency: 'USD', amount: 1 }]);
      expect(replaceAll).toHaveBeenCalledWith(
        'addon',
        'addon-1',
        [{ currency: 'USD', amount: 1 }],
        undefined,
        undefined,
      );

      await service.save(CatalogPriceTargetType.ADDON, 'addon-1', null as never);
      expect(replaceAll).toHaveBeenLastCalledWith('addon', 'addon-1', [], undefined, undefined);
      replaceAll.mockRestore();
    });

    it('deletes the prices of each given target once', async () => {
      const deleteForTarget = jest.spyOn(catalogPrices, 'deleteForTarget').mockResolvedValue(undefined);

      await service.deleteForTargets(CatalogPriceTargetType.SERVICE_PLAN_METER, ['a', undefined, 'a', 'b', null]);

      // The customer cloud price set of each item goes with it.
      expect(deleteForTarget.mock.calls).toEqual([
        ['service_plan_meter', 'a'],
        ['service_plan_meter_customer_cloud', 'a'],
        ['service_plan_meter', 'b'],
        ['service_plan_meter_customer_cloud', 'b'],
      ]);
      deleteForTarget.mockRestore();
    });
  });

  it('sameCatalogPrices ignores order and compares amounts numerically', () => {
    expect(
      sameCatalogPrices(
        [
          { currency: 'USD', amount: 1 },
          { currency: 'GBP', amount: 2 },
        ],
        [
          { currency: 'GBP', amount: 2 },
          { currency: 'USD', amount: 1 },
        ],
      ),
    ).toBe(true);
    expect(sameCatalogPrices([{ currency: 'USD', amount: 1 }], [{ currency: 'USD', amount: 1.5 }])).toBe(false);
    expect(sameCatalogPrices([], [{ currency: 'USD', amount: 1 }])).toBe(false);
  });

  describe('CatalogPricePreviewQueryDto', () => {
    it('splits comma-separated currencies and validates them as known codes', async () => {
      const { plainToInstance } = await import('class-transformer');
      const { validate } = await import('class-validator');
      const ok = plainToInstance(CatalogPricePreviewQueryDto, {
        targetType: 'meter',
        eurAmount: '0.5',
        currencies: 'usd, gbp',
      });

      expect(ok.currencies).toEqual(['USD', 'GBP']);
      expect(ok.eurAmount).toBe(0.5);
      await expect(validate(ok)).resolves.toEqual([]);

      const bad = plainToInstance(CatalogPricePreviewQueryDto, {
        targetType: 'nope',
        eurAmount: '-1',
        currencies: 'USD,XXX',
      });
      const errors = await validate(bad);

      expect(errors.map((e) => e.property).sort()).toEqual(['currencies', 'eurAmount', 'targetType']);
    });
  });
});
