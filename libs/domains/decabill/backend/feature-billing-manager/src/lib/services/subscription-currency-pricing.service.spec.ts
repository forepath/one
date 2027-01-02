import { CatalogPriceTargetType } from '@decabill/tax-currency-api';
import { CurrencyPriceUnavailableException } from '@forepath/decabill/backend/util-contributor-host';

import { BILLING_BASE_PRICE_CONFIG_KEY } from '../catalog/constants/period-price.constants';
import { BillingIntervalType, type ServicePlanEntity } from '../entities/service-plan.entity';
import { currencyPricingOf } from '../testing/prices.testing';
import { convertAddonPriceToPlanPeriod } from '../utils/addon-pricing.util';
import { BILLING_CURRENCY_PRICING_CONFIG_KEY } from '../utils/subscription-currency-pricing.util';

import { PricingService } from './pricing.service';
import { SubscriptionCurrencyPricingService } from './subscription-currency-pricing.service';

describe('SubscriptionCurrencyPricingService', () => {
  const catalogPrices = { findForTargets: jest.fn() };
  const fx = { findRate: jest.fn() };
  const providerServerTypesService = { getServerTypes: jest.fn() };
  const pricingService = new PricingService();
  const currencyPricing = currencyPricingOf(catalogPrices, fx);
  const service = new SubscriptionCurrencyPricingService(
    currencyPricing,
    pricingService,
    fx as never,
    providerServerTypesService as never,
  );
  // EUR period price: 10 + 20 % + 1 = 13.
  const plan = {
    id: 'plan-1',
    basePrice: '10',
    marginPercent: '20',
    marginFixed: '1',
    billingIntervalType: BillingIntervalType.MONTH,
    billingIntervalValue: 1,
    serviceType: null,
  } as unknown as ServicePlanEntity;
  const addon = {
    id: 'addon-1',
    basePrice: '5',
    priceIntervalType: BillingIntervalType.MONTH,
    priceIntervalValue: 1,
  };

  function rate(value: number, rateDate = '2026-12-01') {
    return { rate: value, rateDate, source: 'ecb' };
  }

  beforeEach(() => {
    jest.clearAllMocks();
    catalogPrices.findForTargets.mockResolvedValue([]);
    fx.findRate.mockResolvedValue(rate(1.1));
    providerServerTypesService.getServerTypes.mockResolvedValue([]);
  });

  describe('EUR (unchanged behaviour)', () => {
    it('prices plans and addons exactly like PricingService / convertAddonPriceToPlanPeriod without rates', async () => {
      await expect(service.buildSnapshot(plan, 'EUR')).resolves.toBeNull();
      await expect(service.planPeriodNet({ currency: undefined, plan })).resolves.toBe(
        pricingService.calculate(plan).totalPrice,
      );
      await expect(service.planPeriodNet({ currency: 'EUR', plan, eurBase: 20 })).resolves.toBe(
        pricingService.calculate(plan, 20).totalPrice,
      );
      await expect(service.addonPeriodPrice(addon, plan, 'EUR')).resolves.toBe(
        convertAddonPriceToPlanPeriod(addon, plan),
      );
      await expect(service.eurAmountIn(3.333, 'EUR')).resolves.toBe(3.333);
      expect(fx.findRate).not.toHaveBeenCalled();
      expect(catalogPrices.findForTargets).not.toHaveBeenCalled();
    });

    it('prepareOrderConfig returns the config object unchanged', async () => {
      const config = { serverType: 'cx22' };

      await expect(service.prepareOrderConfig({ plan, currency: 'EUR', configSnapshot: config })).resolves.toEqual({
        configSnapshot: config,
        snapshot: null,
      });
      expect(providerServerTypesService.getServerTypes).not.toHaveBeenCalled();
    });
  });

  describe('derived prices', () => {
    it('freezes the rate of the order and keeps billing at it', async () => {
      const snapshot = await service.buildSnapshot(plan, 'USD');

      expect(snapshot).toEqual({ currency: 'USD', source: 'derived', rate: 1.1, rateDate: '2026-12-01' });

      fx.findRate.mockResolvedValue(rate(1.3, '2026-12-03'));

      // 13 EUR × 1.1 (frozen), not × 1.3 (today).
      await expect(service.planPeriodNet({ currency: 'USD', plan, snapshot })).resolves.toBe(14.3);
    });

    it('follows EUR edits and server type bases at the frozen rate', async () => {
      const snapshot = { currency: 'USD', source: 'derived' as const, rate: 1.1, rateDate: '2026-12-01' };

      // Base 20: 20 + 4 + 1 = 25 EUR → 27.50 USD.
      await expect(service.planPeriodNet({ currency: 'USD', plan, eurBase: 20, snapshot })).resolves.toBe(27.5);
    });

    it('rounds to the minor units of the currency', async () => {
      fx.findRate.mockResolvedValue(rate(161.237));

      const snapshot = await service.buildSnapshot(plan, 'JPY');

      // 13 × 161.237 = 2096.081 → 2096.
      await expect(service.planPeriodNet({ currency: 'JPY', plan, snapshot })).resolves.toBe(2096);
    });

    it('throws without a rate (never bills EUR amounts as another currency)', async () => {
      fx.findRate.mockResolvedValue(null);

      await expect(service.buildSnapshot(plan, 'USD')).rejects.toBeInstanceOf(CurrencyPriceUnavailableException);
      await expect(service.planPeriodNet({ currency: 'USD', plan })).rejects.toBeInstanceOf(
        CurrencyPriceUnavailableException,
      );
    });

    it('a server type base is always derived (like the order preview), even with an explicit plan price', async () => {
      catalogPrices.findForTargets.mockResolvedValue([{ targetId: 'plan-1', amount: '15.0000' }]);

      const snapshot = await service.buildSnapshot(plan, 'USD', { eurBase: 10 });

      expect(snapshot?.source).toBe('derived');
      expect(catalogPrices.findForTargets).toHaveBeenCalledWith(
        CatalogPriceTargetType.SERVICE_PLAN,
        [],
        'USD',
        undefined,
      );
    });
  });

  describe('explicit prices', () => {
    beforeEach(() => {
      catalogPrices.findForTargets.mockResolvedValue([{ targetId: 'plan-1', amount: '15.0000' }]);
    });

    it('freezes the explicit plan price', async () => {
      const snapshot = await service.buildSnapshot(plan, 'USD');

      expect(snapshot).toEqual({
        currency: 'USD',
        source: 'explicit',
        rate: 1.1,
        rateDate: '2026-12-01',
        amount: 15,
      });

      catalogPrices.findForTargets.mockResolvedValue([{ targetId: 'plan-1', amount: '18.0000' }]);

      // The edited catalog price only applies through the price-change flow.
      await expect(service.planPeriodNet({ currency: 'USD', plan, snapshot })).resolves.toBe(15);
    });

    it('works without a rate while no server type difference has to be converted', async () => {
      fx.findRate.mockResolvedValue(null);

      const snapshot = await service.buildSnapshot(plan, 'USD');

      expect(snapshot).toMatchObject({ source: 'explicit', amount: 15, rate: null });
      await expect(service.planPeriodNet({ currency: 'USD', plan, snapshot })).resolves.toBe(15);
    });

    it('adds the EUR difference of another server type at the frozen rate', async () => {
      const snapshot = { currency: 'USD', source: 'explicit' as const, rate: 1.1, rateDate: null, amount: 15 };

      // (25 − 13) EUR × 1.1 = 13.20 → 28.20.
      await expect(service.planPeriodNet({ currency: 'USD', plan, eurBase: 20, snapshot })).resolves.toBe(28.2);
    });
  });

  describe('fixed (offer) prices', () => {
    it('bills the negotiated amount and converts later base differences', async () => {
      const snapshot = await service.buildSnapshot(plan, 'USD', { eurBase: 10, fixedPlanAmount: 12.5 });

      expect(snapshot).toEqual({
        currency: 'USD',
        source: 'fixed',
        rate: 1.1,
        rateDate: '2026-12-01',
        amount: 12.5,
        eurBase: 10,
      });
      await expect(service.planPeriodNet({ currency: 'USD', plan, eurBase: 10, snapshot })).resolves.toBe(12.5);
      await expect(service.planPeriodNet({ currency: 'USD', plan, eurBase: 20, snapshot })).resolves.toBe(25.7);
    });
  });

  describe('addons and other amounts', () => {
    it('prices addons per plan period in the currency (explicit or derived)', async () => {
      await expect(service.addonPeriodPrice(addon, plan, 'USD')).resolves.toBe(5.5);

      catalogPrices.findForTargets.mockResolvedValue([{ targetId: 'addon-1', amount: '4.9900' }]);

      await expect(
        service.addonPeriodPrice(addon, { ...plan, billingIntervalType: BillingIntervalType.YEAR }, 'USD'),
      ).resolves.toBeCloseTo(60.71, 2);
    });

    it('converts non-catalog EUR amounts at today rate', async () => {
      await expect(service.eurAmountIn(10, 'USD')).resolves.toBe(11);
    });
  });

  describe('prepareOrderConfig', () => {
    it('stores the snapshot and the EUR infrastructure base of the order', async () => {
      const result = await service.prepareOrderConfig({
        plan,
        currency: 'USD',
        configSnapshot: { serverType: 'cx22', [BILLING_BASE_PRICE_CONFIG_KEY]: 12 },
      });

      expect(result.configSnapshot).toEqual({
        serverType: 'cx22',
        [BILLING_BASE_PRICE_CONFIG_KEY]: 12,
        [BILLING_CURRENCY_PRICING_CONFIG_KEY]: {
          currency: 'USD',
          source: 'derived',
          rate: 1.1,
          rateDate: '2026-12-01',
        },
      });
    });

    it('takes the addon prices off a negotiated period price', async () => {
      const result = await service.prepareOrderConfig({
        plan,
        currency: 'USD',
        configSnapshot: {},
        addons: [addon],
        fixedPeriodNet: 20,
      });

      // 20 − 5.50 (addon) = 14.50 for the plan.
      expect(result.snapshot).toMatchObject({ source: 'fixed', amount: 14.5, eurBase: 10 });
    });

    it('orderPeriodNet sums plan and addons in the currency', async () => {
      await expect(
        service.orderPeriodNet({ plan, currency: 'USD', configSnapshot: {}, addons: [addon] }),
      ).resolves.toBe(19.8);
      await expect(
        service.orderPeriodNet({ plan, currency: 'EUR', configSnapshot: {}, addons: [addon] }),
      ).resolves.toBe(18);
    });
  });

  describe('addons added later (frozen basis)', () => {
    it('uses the frozen rate, not today rate, and the explicit price first', async () => {
      fx.findRate.mockResolvedValue(rate(1.5));

      await expect(service.addonPeriodPriceAtRate(addon, plan, 'USD', 1.1)).resolves.toBe(5.5);

      catalogPrices.findForTargets.mockResolvedValue([{ targetId: 'addon-1', amount: '4.0000' }]);

      await expect(service.addonPeriodPriceAtRate(addon, plan, 'USD', 1.1)).resolves.toBe(4);
      await expect(service.addonPeriodPriceAtRate(addon, plan, 'USD', null)).resolves.toBe(4);
    });

    it('throws without an explicit price and without a rate; EUR unchanged', async () => {
      await expect(service.addonPeriodPriceAtRate(addon, plan, 'USD', null)).rejects.toBeInstanceOf(
        CurrencyPriceUnavailableException,
      );
      await expect(service.addonPeriodPriceAtRate(addon, plan, 'EUR', null)).resolves.toBe(
        convertAddonPriceToPlanPeriod(addon, plan),
      );
    });

    it('addonRateFor prefers the frozen snapshot rate and freezes today rate otherwise', async () => {
      const derived = { currency: 'USD', source: 'derived' as const, rate: 1.1, rateDate: '2026-12-01' };
      const explicitOnly = { currency: 'USD', source: 'explicit' as const, rate: null, rateDate: null, amount: 15 };

      fx.findRate.mockResolvedValue(rate(1.2, '2026-12-03'));

      await expect(service.addonRateFor('USD', derived)).resolves.toEqual({
        rate: 1.1,
        rateDate: '2026-12-01',
        frozen: false,
      });
      await expect(service.addonRateFor('USD', explicitOnly)).resolves.toEqual({
        rate: 1.2,
        rateDate: '2026-12-03',
        frozen: true,
      });
      await expect(service.addonRateFor('EUR', null)).resolves.toBeNull();

      fx.findRate.mockResolvedValue(null);

      await expect(service.addonRateFor('USD', explicitOnly)).resolves.toBeNull();
    });
  });
});
