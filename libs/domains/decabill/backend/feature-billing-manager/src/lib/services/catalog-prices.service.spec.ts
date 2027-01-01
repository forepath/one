import { BadRequestException, NotFoundException } from '@nestjs/common';

import { CatalogPriceTargetType } from '../constants/catalog-price.constants';

import { CatalogPricesService } from './catalog-prices.service';

jest.mock('@forepath/decabill/backend/util-tenant-query', () => ({ getRequiredTenantId: () => 'tenant-a' }));

const PLAN_ID = '11111111-1111-4111-8111-111111111111';

describe('CatalogPricesService', () => {
  const repository = {
    findForTarget: jest.fn(),
    findForTargets: jest.fn(),
    upsert: jest.fn(),
    deleteOne: jest.fn(),
    deleteForTarget: jest.fn(),
    targetBelongsToTenant: jest.fn(),
  };
  const manager = { tag: 'tx' };
  const dataSource = { transaction: jest.fn(async (run: (m: unknown) => Promise<unknown>) => await run(manager)) };
  const service = new CatalogPricesService(repository as never, dataSource as never);

  beforeEach(() => {
    jest.clearAllMocks();
    repository.targetBelongsToTenant.mockResolvedValue(true);
    repository.findForTarget.mockResolvedValue([]);
    repository.upsert.mockImplementation(async (_t, targetType, targetId, currency, amount) => ({
      targetType,
      targetId,
      currency,
      amount: amount.toFixed(4),
    }));
    repository.deleteOne.mockResolvedValue(true);
  });

  describe('validatePrice', () => {
    it('normalizes the currency and accepts amounts with the currency decimals', () => {
      expect(service.validatePrice(CatalogPriceTargetType.SERVICE_PLAN, ' usd ', 12.5)).toEqual({
        currency: 'USD',
        amount: 12.5,
      });
      expect(service.validatePrice(CatalogPriceTargetType.ADDON, 'JPY', 1200)).toEqual({
        currency: 'JPY',
        amount: 1200,
      });
      expect(service.validatePrice(CatalogPriceTargetType.PROMOTION, 'KWD', 3.125)).toEqual({
        currency: 'KWD',
        amount: 3.125,
      });
      expect(service.validatePrice(CatalogPriceTargetType.METER, 'USD', 0.0125)).toEqual({
        currency: 'USD',
        amount: 0.0125,
      });
      expect(service.validatePrice(CatalogPriceTargetType.SERVICE_PLAN, 'USD', 0)).toEqual({
        currency: 'USD',
        amount: 0,
      });
    });

    it('rejects EUR, unknown codes and bad amounts', () => {
      const bad: Array<[string, number]> = [
        ['EUR', 10],
        ['eur', 10],
        ['XXX', 10],
        ['US', 10],
        ['', 10],
        ['USD', -1],
        ['USD', Number.NaN],
        ['USD', Number.POSITIVE_INFINITY],
        ['USD', 1e11],
        ['USD', 1.234],
        ['JPY', 10.5],
        ['KWD', 1.2345],
      ];

      for (const [currency, amount] of bad) {
        expect(() => service.validatePrice(CatalogPriceTargetType.SERVICE_PLAN, currency, amount)).toThrow(
          BadRequestException,
        );
      }
    });

    it('accepts an explicit EUR price only for articles (EUR is derived for every other item)', () => {
      expect(() => service.validatePrice(CatalogPriceTargetType.SERVICE_PLAN, 'EUR', 10, 'CHF')).toThrow(
        BadRequestException,
      );
      expect(() => service.validatePrice(CatalogPriceTargetType.ADDON, 'EUR', 10, 'USD')).toThrow(BadRequestException);
      expect(service.validatePrice(CatalogPriceTargetType.INVENTORY_ARTICLE, 'EUR', 10, 'USD')).toEqual({
        currency: 'EUR',
        amount: 10,
      });
    });

    it('rejects unknown target types', () => {
      expect(() => service.validatePrice('plan' as CatalogPriceTargetType, 'USD', 1)).toThrow(BadRequestException);
    });
  });

  describe('set', () => {
    it('stamps the current tenant after checking the target belongs to it', async () => {
      await expect(service.set(CatalogPriceTargetType.SERVICE_PLAN, PLAN_ID, 'usd', 21.5)).resolves.toEqual({
        currency: 'USD',
        amount: 21.5,
      });
      expect(repository.targetBelongsToTenant).toHaveBeenCalledWith(
        CatalogPriceTargetType.SERVICE_PLAN,
        PLAN_ID,
        'tenant-a',
        undefined,
      );
      expect(repository.upsert).toHaveBeenCalledWith(
        'tenant-a',
        CatalogPriceTargetType.SERVICE_PLAN,
        PLAN_ID,
        'USD',
        21.5,
        undefined,
      );
    });

    it('404s for targets of other tenants and malformed ids without querying', async () => {
      repository.targetBelongsToTenant.mockResolvedValueOnce(false);

      await expect(service.set(CatalogPriceTargetType.ADDON, PLAN_ID, 'USD', 1)).rejects.toBeInstanceOf(
        NotFoundException,
      );
      await expect(service.set(CatalogPriceTargetType.ADDON, 'not-a-uuid', 'USD', 1)).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(repository.targetBelongsToTenant).toHaveBeenCalledTimes(1);
      expect(repository.upsert).not.toHaveBeenCalled();
    });
  });

  describe('replaceAll', () => {
    it('removes currencies not listed and upserts the rest in one transaction', async () => {
      repository.findForTarget
        .mockResolvedValueOnce([
          { currency: 'USD', amount: '1.0000' },
          { currency: 'GBP', amount: '2.0000' },
        ])
        .mockResolvedValueOnce([{ targetId: PLAN_ID, currency: 'USD', amount: '3.0000' }]);

      await expect(
        service.replaceAll(CatalogPriceTargetType.SERVICE_PLAN, PLAN_ID, [{ currency: 'usd', amount: 3 }]),
      ).resolves.toEqual([{ currency: 'USD', amount: 3 }]);
      expect(dataSource.transaction).toHaveBeenCalledTimes(1);
      expect(repository.deleteOne).toHaveBeenCalledWith(CatalogPriceTargetType.SERVICE_PLAN, PLAN_ID, 'GBP', manager);
      expect(repository.deleteOne).toHaveBeenCalledTimes(1);
      expect(repository.upsert).toHaveBeenCalledWith(
        'tenant-a',
        CatalogPriceTargetType.SERVICE_PLAN,
        PLAN_ID,
        'USD',
        3,
        manager,
      );
    });

    it('rejects duplicate currencies before writing', async () => {
      await expect(
        service.replaceAll(CatalogPriceTargetType.SERVICE_PLAN, PLAN_ID, [
          { currency: 'USD', amount: 1 },
          { currency: 'usd', amount: 2 },
        ]),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(dataSource.transaction).not.toHaveBeenCalled();
    });
  });

  describe('delete', () => {
    it('deletes one currency and 404s when there was none', async () => {
      await service.delete(CatalogPriceTargetType.METER, PLAN_ID, 'usd');
      expect(repository.deleteOne).toHaveBeenCalledWith(CatalogPriceTargetType.METER, PLAN_ID, 'USD', undefined);

      repository.deleteOne.mockResolvedValueOnce(false);
      await expect(service.delete(CatalogPriceTargetType.METER, PLAN_ID, 'GBP')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  it('lists prices of many targets grouped by id', async () => {
    repository.findForTargets.mockResolvedValue([
      { targetId: 'a', currency: 'GBP', amount: '1.5000' },
      { targetId: 'a', currency: 'USD', amount: '2.0000' },
      { targetId: 'b', currency: 'USD', amount: '3.0000' },
    ]);

    const map = await service.listForTargets(CatalogPriceTargetType.ADDON, ['a', 'b', 'c']);

    expect(map.get('a')).toEqual([
      { currency: 'GBP', amount: 1.5 },
      { currency: 'USD', amount: 2 },
    ]);
    expect(map.get('b')).toEqual([{ currency: 'USD', amount: 3 }]);
    expect(map.has('c')).toBe(false);
  });
});
