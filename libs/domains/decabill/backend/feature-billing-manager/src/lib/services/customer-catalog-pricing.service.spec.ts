import { CatalogPriceTargetType } from '../constants/catalog-price.constants';
import type { AttachedMeterResponseDto } from '../dto/meter-response.dto';
import { BillingIntervalType, type ServicePlanEntity } from '../entities/service-plan.entity';

import { CustomerCatalogPricingService } from './customer-catalog-pricing.service';
import { PricingService } from './pricing.service';

describe('CustomerCatalogPricingService', () => {
  const dataSource = { query: jest.fn() };
  const currencyPricing = { priceMany: jest.fn() };
  const customerCurrency = { resolve: jest.fn(), tenantDefaultCurrency: jest.fn(() => 'EUR') };
  const service = new CustomerCatalogPricingService(
    dataSource as never,
    currencyPricing as never,
    customerCurrency as never,
    new PricingService(),
  );
  const plan = {
    id: 'plan-1',
    basePrice: '10',
    marginPercent: '20',
    marginFixed: '1',
    billingIntervalType: BillingIntervalType.MONTH,
    billingIntervalValue: 1,
  } as ServicePlanEntity;
  const meter = (overrides: Partial<AttachedMeterResponseDto> = {}): AttachedMeterResponseDto => ({
    meterId: 'meter-1',
    key: 'traffic',
    name: 'Traffic',
    aggregator: 'sum' as AttachedMeterResponseDto['aggregator'],
    defaultUnitPriceNet: 0.01,
    unitPriceNetOverride: null,
    effectiveUnitPriceNet: 0.01,
    defaultIncludedUsage: 0,
    includedUsageOverride: null,
    effectiveIncludedUsage: 0,
    isActive: true,
    source: 'manual',
    required: false,
    ...overrides,
  });

  beforeEach(() => {
    jest.clearAllMocks();
    customerCurrency.tenantDefaultCurrency.mockReturnValue('EUR');
  });

  describe('currencyForRequest', () => {
    it('uses EUR for administrators and the static API key', async () => {
      await expect(service.currencyForRequest({ user: { id: 'a', roles: ['admin'] } } as never)).resolves.toBe('EUR');
      await expect(service.currencyForRequest({ apiKeyAuthenticated: true } as never)).resolves.toBe('EUR');
      expect(customerCurrency.resolve).not.toHaveBeenCalled();
    });

    it("uses the customer's billing currency, the tenant default for anonymous callers", async () => {
      customerCurrency.resolve.mockResolvedValue('USD');
      customerCurrency.tenantDefaultCurrency.mockReturnValue('CHF');

      await expect(service.currencyForRequest({ user: { id: 'u1', roles: ['user'] } } as never)).resolves.toBe('USD');
      await expect(service.currencyForRequest(undefined)).resolves.toBe('CHF');
      expect(customerCurrency.resolve).toHaveBeenCalledWith('u1');
    });
  });

  describe('EUR', () => {
    it('returns the EUR amounts unchanged without pricing or database calls', async () => {
      await expect(service.planPrice(plan, 'EUR')).resolves.toBe(13);
      await expect(service.planPrice(plan, 'EUR', 20)).resolves.toBe(25);
      await expect(service.deriveAmount(9.99, 'EUR')).resolves.toBe(9.99);
      expect(await service.addonBasePrices([{ id: 'a1', basePrice: '5' }], 'EUR')).toEqual(new Map([['a1', '5']]));
      expect(await service.priceAttachedMeters([meter()], { kind: 'addon', addonId: 'a1' }, 'EUR')).toEqual([
        { ...meter(), currency: 'EUR' },
      ]);
      expect(currencyPricing.priceMany).not.toHaveBeenCalled();
      expect(dataSource.query).not.toHaveBeenCalled();
    });
  });

  describe('other currencies', () => {
    it('prices plans by id (explicit prices apply) and derives live server type totals', async () => {
      currencyPricing.priceMany.mockResolvedValueOnce([{ amount: 14.5 }]).mockResolvedValueOnce([null]);

      await expect(service.planPrice(plan, 'USD')).resolves.toBe(14.5);
      await expect(service.planPrice(plan, 'USD', 20)).resolves.toBeNull();
      expect(currencyPricing.priceMany).toHaveBeenNthCalledWith(
        1,
        CatalogPriceTargetType.SERVICE_PLAN,
        [{ targetId: 'plan-1', eurAmount: 13 }],
        'USD',
        { allowMissing: true },
      );
      expect(currencyPricing.priceMany).toHaveBeenNthCalledWith(
        2,
        CatalogPriceTargetType.SERVICE_PLAN,
        [{ targetId: null, eurAmount: 25 }],
        'USD',
        { allowMissing: true },
      );
    });

    it('prices addon base prices; addons without a base price stay free, missing prices are undefined', async () => {
      currencyPricing.priceMany.mockResolvedValue([{ amount: 5.4 }, null]);

      const prices = await service.addonBasePrices(
        [
          { id: 'a1', basePrice: '5' },
          { id: 'a2', basePrice: null },
          { id: 'a3', basePrice: '2' },
        ],
        'USD',
      );

      expect([...prices.entries()]).toEqual([
        ['a1', '5.4'],
        ['a2', null],
        ['a3', undefined],
      ]);
      expect(
        service.addonPeriodPrice(
          { basePrice: '5', priceIntervalType: BillingIntervalType.MONTH, priceIntervalValue: 1 },
          { billingIntervalType: BillingIntervalType.YEAR, billingIntervalValue: 1 },
          '5.4',
          'USD',
        ),
      ).toBeCloseTo(65.7, 1);
      expect(service.addonPeriodPrice({ basePrice: '5' }, plan, undefined)).toBeNull();
    });

    it('prices meter defaults and overrides (override rows looked up by owner) and flags missing prices', async () => {
      const meters = [
        meter(),
        meter({ meterId: 'meter-2', unitPriceNetOverride: 0.02, effectiveUnitPriceNet: 0.02 }),
        meter({ meterId: 'meter-3', inherited: true, unitPriceNetOverride: 0.03, effectiveUnitPriceNet: 0.03 }),
      ];

      dataSource.query
        .mockResolvedValueOnce([{ id: 'link-2', meter_id: 'meter-2' }])
        .mockResolvedValueOnce([{ id: 'link-3', meter_id: 'meter-3' }]);
      currencyPricing.priceMany
        .mockResolvedValueOnce([{ amount: 0.011 }, { amount: 0.011 }, { amount: 0.011 }])
        .mockResolvedValueOnce([{ amount: 0.025 }])
        .mockResolvedValueOnce([null]);

      const result = await service.priceAttachedMeters(
        meters,
        { kind: 'plan', planId: 'plan-1', serviceTypeId: 'type-1' },
        'USD',
      );

      expect(dataSource.query).toHaveBeenNthCalledWith(1, expect.stringContaining('billing_service_plan_meters'), [
        'plan-1',
        ['meter-2'],
      ]);
      expect(dataSource.query).toHaveBeenNthCalledWith(2, expect.stringContaining('billing_service_type_meters'), [
        'type-1',
        ['meter-3'],
      ]);
      expect(currencyPricing.priceMany).toHaveBeenNthCalledWith(
        2,
        CatalogPriceTargetType.SERVICE_PLAN_METER,
        [{ targetId: 'link-2', eurAmount: 0.02 }],
        'USD',
        { allowMissing: true },
      );
      expect(result.map((m) => [m.meterId, m.effectiveUnitPriceNet, m.currency, m.priceUnavailable])).toEqual([
        ['meter-1', 0.011, 'USD', undefined],
        ['meter-2', 0.025, 'USD', undefined],
        ['meter-3', null, 'USD', true],
      ]);
    });

    it('uses attachment ids from the response when present', async () => {
      currencyPricing.priceMany.mockResolvedValueOnce([{ amount: 0.011 }]).mockResolvedValueOnce([{ amount: 0.02 }]);

      await service.priceAttachedMeters(
        [meter({ attachmentId: 'link-9', unitPriceNetOverride: 0.02 })],
        { kind: 'addon', addonId: 'addon-1' },
        'USD',
      );

      expect(dataSource.query).not.toHaveBeenCalled();
      expect(currencyPricing.priceMany).toHaveBeenLastCalledWith(
        CatalogPriceTargetType.ADDON_METER,
        [{ targetId: 'link-9', eurAmount: 0.02 }],
        'USD',
        { allowMissing: true },
      );
    });
  });
});
