import { TaxCategory } from '../constants/tax-category.constants';
import {
  ProviderCatalogUnavailableException,
  ProviderPriceUnavailableException,
  type ProviderServerTypesService,
} from '../services/provider-server-types.service';
import type { TaxCalculationService } from '../services/tax-calculation.service';

import {
  BILLING_BASE_PRICE_CONFIG_KEY,
  buildBackorderRequestedConfigSnapshot,
  extractBillingBasePriceOverride,
  ignoreProviderPriceUnavailable,
  resolveLowestServerTypePriceMonthly,
  resolvePeriodTotalPrice,
  resolveServerTypePriceMonthly,
  resolveConfigSnapshotBillingBaseOverride,
  resolveSubscriptionBillingBaseOverride,
} from './server-type-billing.utils';

describe('server-type-billing.utils', () => {
  describe('extractBillingBasePriceOverride', () => {
    it('returns numeric billingBasePrice from snapshot', () => {
      expect(extractBillingBasePriceOverride({ [BILLING_BASE_PRICE_CONFIG_KEY]: 12.5 })).toBe(12.5);
    });

    it('parses string billingBasePrice from snapshot', () => {
      expect(extractBillingBasePriceOverride({ [BILLING_BASE_PRICE_CONFIG_KEY]: '8.25' })).toBe(8.25);
    });

    it('returns undefined when billingBasePrice is missing or invalid', () => {
      expect(extractBillingBasePriceOverride(undefined)).toBeUndefined();
      expect(extractBillingBasePriceOverride({ serverType: 'cx11' })).toBeUndefined();
      expect(extractBillingBasePriceOverride({ [BILLING_BASE_PRICE_CONFIG_KEY]: 'n/a' })).toBeUndefined();
    });
  });

  it('never asks the platform for prices of own cloud accounts that do not contain the server', async () => {
    const service = {
      getServerTypes: jest.fn().mockRejectedValue(new ProviderCatalogUnavailableException('hetzner', 'no token')),
    };
    const plan = {
      basePrice: '7.5',
      autoRecalculatePriceDaily: false,
      allowCustomerServerTypeSelection: true,
      pricingVariant: 'customer_cloud' as const,
    };
    const item = { configSnapshot: { serverType: 'cx23' }, serviceType: { provider: 'hetzner' } };

    await expect(resolveSubscriptionBillingBaseOverride([item], plan, service as never)).resolves.toBeUndefined();
    await expect(
      resolveConfigSnapshotBillingBaseOverride(item.configSnapshot, item.serviceType, plan, service as never),
    ).resolves.toBeUndefined();
    expect(service.getServerTypes).not.toHaveBeenCalled();
    await expect(
      resolveSubscriptionBillingBaseOverride([item], { ...plan, pricingVariant: undefined }, service as never),
    ).rejects.toThrow();
  });

  describe('resolveServerTypePriceMonthly', () => {
    it('treats a price of zero as missing', async () => {
      const service = { getServerTypes: jest.fn().mockResolvedValue([{ id: 'cx11', priceMonthly: 0 }]) };

      await expect(resolveServerTypePriceMonthly(service as never, 'hetzner', 'cx11')).resolves.toBeNull();
      await expect(resolveLowestServerTypePriceMonthly(service as never, 'hetzner', ['cx11'])).resolves.toBeNull();
    });

    it('returns provider catalog price for matching server type', async () => {
      const providerServerTypesService = {
        getServerTypes: jest.fn().mockResolvedValue([
          { id: 'cx11', priceMonthly: 4.15 },
          { id: 'cpx11', priceMonthly: 6.49 },
        ]),
      } as unknown as ProviderServerTypesService;

      await expect(resolveServerTypePriceMonthly(providerServerTypesService, 'hetzner', 'cpx11', {})).resolves.toBe(
        6.49,
      );
    });

    it('throws instead of using a foreign price when no exchange rate is available', async () => {
      const providerServerTypesService = {
        getServerTypes: jest
          .fn()
          .mockResolvedValue([
            { id: 's-1vcpu-1gb', priceUnavailable: true, providerCurrency: 'USD', providerPriceMonthly: 6 },
          ]),
      } as unknown as ProviderServerTypesService;

      await expect(
        resolveServerTypePriceMonthly(providerServerTypesService, 'digital-ocean', 's-1vcpu-1gb', {}),
      ).rejects.toBeInstanceOf(ProviderPriceUnavailableException);
    });
  });

  describe('resolveLowestServerTypePriceMonthly', () => {
    it('leaves out types whose price is unavailable', async () => {
      const providerServerTypesService = {
        getServerTypes: jest.fn().mockResolvedValue([
          { id: 'a', priceUnavailable: true, providerPriceMonthly: 1 },
          { id: 'b', priceMonthly: 7 },
        ]),
      } as unknown as ProviderServerTypesService;

      await expect(resolveLowestServerTypePriceMonthly(providerServerTypesService, 'p', ['a', 'b'], {})).resolves.toBe(
        7,
      );
    });
  });

  describe('ignoreProviderPriceUnavailable', () => {
    it('swallows only the unavailable-price error', () => {
      expect(ignoreProviderPriceUnavailable(new ProviderPriceUnavailableException('x', 'USD'))).toBeUndefined();
      expect(() => ignoreProviderPriceUnavailable(new Error('boom'))).toThrow('boom');
      expect(
        ignoreProviderPriceUnavailable(new ProviderCatalogUnavailableException('hetzner', 'HETZNER_API_TOKEN not set')),
      ).toBeUndefined();
    });
  });

  describe('resolveSubscriptionBillingBaseOverride', () => {
    const providerServerTypesService = {
      getServerTypes: jest.fn().mockResolvedValue([
        { id: 'cx11', priceMonthly: 4.15 },
        { id: 'cpx11', priceMonthly: 6.49 },
      ]),
    } as unknown as ProviderServerTypesService;
    const choicePlan = { autoRecalculatePriceDaily: false, allowCustomerServerTypeSelection: true, basePrice: '5' };

    beforeEach(() => {
      jest.clearAllMocks();
    });

    it('uses the plan base price where the server price depends on the region', async () => {
      const regional = { ...providerServerTypesService, isRegionalCatalog: () => true } as never;
      const configSnapshot = { serverType: 'cpx11' };
      const serviceType = { provider: 'aws', providerDefaults: {} };

      await expect(
        resolveSubscriptionBillingBaseOverride([{ configSnapshot, serviceType }], choicePlan, regional),
      ).resolves.toBeUndefined();
      await expect(
        resolveConfigSnapshotBillingBaseOverride(configSnapshot, serviceType, choicePlan, regional),
      ).resolves.toBeUndefined();
      expect(providerServerTypesService.getServerTypes).not.toHaveBeenCalled();
    });

    it('prefers billingBasePrice snapshot over serverType fallback', async () => {
      const result = await resolveSubscriptionBillingBaseOverride(
        [
          {
            configSnapshot: { serverType: 'cpx11', [BILLING_BASE_PRICE_CONFIG_KEY]: 9.99 },
            serviceType: { provider: 'hetzner', providerDefaults: {} },
          },
        ],
        choicePlan,
        providerServerTypesService,
      );

      expect(result).toBe(9.99);
      expect(providerServerTypesService.getServerTypes).not.toHaveBeenCalled();
    });

    it('resolves price from serverType when billingBasePrice snapshot is missing', async () => {
      const result = await resolveSubscriptionBillingBaseOverride(
        [
          {
            configSnapshot: { serverType: 'cpx11' },
            serviceType: { provider: 'hetzner', providerDefaults: {} },
          },
        ],
        choicePlan,
        providerServerTypesService,
      );

      expect(result).toBe(6.49);
      expect(providerServerTypesService.getServerTypes).toHaveBeenCalledWith('hetzner', {});
    });

    it('never replaces the price of a fixed-price plan with the live provider price', async () => {
      const items = [
        { configSnapshot: { serverType: 'cpx11' }, serviceType: { provider: 'hetzner', providerDefaults: {} } },
      ];
      const fixedPlan = { ...choicePlan, allowCustomerServerTypeSelection: false };

      await expect(
        resolveSubscriptionBillingBaseOverride(items, fixedPlan, providerServerTypesService),
      ).resolves.toBeUndefined();
      await expect(
        resolveConfigSnapshotBillingBaseOverride(
          items[0].configSnapshot,
          items[0].serviceType,
          fixedPlan,
          providerServerTypesService,
        ),
      ).resolves.toBeUndefined();
      expect(providerServerTypesService.getServerTypes).not.toHaveBeenCalled();

      // A frozen price still wins, and a plan without any price of its own never bills zero.
      await expect(
        resolveSubscriptionBillingBaseOverride(
          [{ ...items[0], configSnapshot: { serverType: 'cpx11', [BILLING_BASE_PRICE_CONFIG_KEY]: 7 } }],
          fixedPlan,
          providerServerTypesService,
        ),
      ).resolves.toBe(7);
      await expect(
        resolveSubscriptionBillingBaseOverride(items, { ...fixedPlan, basePrice: '0' }, providerServerTypesService),
      ).resolves.toBe(6.49);
    });

    it('returns undefined when no snapshot or resolvable server type exists', async () => {
      await expect(
        resolveSubscriptionBillingBaseOverride([], choicePlan, providerServerTypesService),
      ).resolves.toBeUndefined();
      await expect(
        resolveSubscriptionBillingBaseOverride(
          [{ configSnapshot: {}, serviceType: { provider: 'hetzner' } }],
          choicePlan,
          providerServerTypesService,
        ),
      ).resolves.toBeUndefined();
    });
  });

  describe('buildBackorderRequestedConfigSnapshot', () => {
    it('merges resolved serverType and billingBasePrice into sanitized customer config', () => {
      const snapshot = buildBackorderRequestedConfigSnapshot(
        { region: 'fsn1' },
        { serverType: 'cpx11', [BILLING_BASE_PRICE_CONFIG_KEY]: 6.49 },
      );

      expect(snapshot).toEqual({
        region: 'fsn1',
        serverType: 'cpx11',
        [BILLING_BASE_PRICE_CONFIG_KEY]: 6.49,
      });
    });

    it('keeps customer serverType when present and adds billingBasePrice from effective config', () => {
      const snapshot = buildBackorderRequestedConfigSnapshot(
        { region: 'fsn1', serverType: 'cpx11' },
        { serverType: 'cpx11', [BILLING_BASE_PRICE_CONFIG_KEY]: 6.49 },
      );

      expect(snapshot.serverType).toBe('cpx11');
      expect(snapshot[BILLING_BASE_PRICE_CONFIG_KEY]).toBe(6.49);
    });
  });

  describe('resolvePeriodTotalPrice', () => {
    const pricingService = {
      calculate: jest.fn((plan, override) => ({
        totalPrice: (override ?? Number(plan.basePrice)) + 1,
      })),
    } as unknown as import('../services/pricing.service').PricingService;
    const taxCalculationService = {
      computeLines: jest.fn((inputs) => {
        const net = inputs[0].unitPriceNet;

        return { totalGross: Math.round(net * 1.19 * 100) / 100 };
      }),
    } as unknown as TaxCalculationService;

    it('returns gross period price incl. standard VAT from billingBasePrice override', async () => {
      const plan = {
        basePrice: '4',
        marginPercent: '0',
        marginFixed: '0',
        taxCategory: TaxCategory.STANDARD,
      } as import('../entities/service-plan.entity').ServicePlanEntity;
      const providerServerTypesService = { getServerTypes: jest.fn() } as unknown as ProviderServerTypesService;

      await expect(
        resolvePeriodTotalPrice(plan, pricingService, taxCalculationService, providerServerTypesService, {
          items: [{ configSnapshot: { billingBasePrice: 6.49 } }],
        }),
      ).resolves.toBe(8.91);
      expect(taxCalculationService.computeLines).toHaveBeenCalledWith(
        [
          {
            description: 'Subscription period',
            quantity: 1,
            unitPriceNet: 7.49,
            taxCategory: TaxCategory.STANDARD,
          },
        ],
        undefined,
      );
    });

    it('uses reduced plan tax category for gross period price', async () => {
      const plan = {
        basePrice: '10',
        marginPercent: '0',
        marginFixed: '0',
        taxCategory: TaxCategory.REDUCED,
      } as import('../entities/service-plan.entity').ServicePlanEntity;
      const providerServerTypesService = { getServerTypes: jest.fn() } as unknown as ProviderServerTypesService;

      await resolvePeriodTotalPrice(plan, pricingService, taxCalculationService, providerServerTypesService, {});

      expect(taxCalculationService.computeLines).toHaveBeenLastCalledWith(
        [
          {
            description: 'Subscription period',
            quantity: 1,
            unitPriceNet: 11,
            taxCategory: TaxCategory.REDUCED,
          },
        ],
        undefined,
      );
    });
  });
});
