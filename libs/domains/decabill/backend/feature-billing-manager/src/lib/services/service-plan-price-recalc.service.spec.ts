import { TaxCategory } from '../constants/tax-category.constants';
import { BillingIntervalType } from '../entities/service-plan.entity';
import { SubscriptionStatus } from '../entities/subscription.entity';

import { CurrencyPricingService } from './currency-pricing.service';
import { PlanInfrastructurePriceService } from './plan-infrastructure-price.service';
import { PricingService } from './pricing.service';
import { ServicePlanPriceRecalcService } from './service-plan-price-recalc.service';
import { SubscriptionCurrencyPricingService } from './subscription-currency-pricing.service';

describe('ServicePlanPriceRecalcService', () => {
  const servicePlansRepository = {
    update: jest.fn(),
    findByIdOrThrow: jest.fn(),
    findAutoRecalculatePriceDaily: jest.fn(),
  };
  const subscriptionsRepository = {
    findEligibleForPriceRecalcByPlanId: jest.fn(),
    findEligibleForCurrencyPriceRecalc: jest.fn(),
    update: jest.fn(),
  };
  const subscriptionItemsRepository = {
    findBySubscription: jest.fn(),
    updateConfigSnapshot: jest.fn(),
  };
  const subscriptionAddonsRepository = {
    findActiveBySubscriptionId: jest.fn(),
  };
  const providerServerTypesService = {
    getServerTypes: jest.fn(),
  };
  const pricingService = new PricingService();
  const invoiceTaxContextService = {
    resolveForUser: jest.fn(),
  };
  const taxCalculationService = {
    computeLines: jest.fn((_lines: Array<{ quantity: number; unitPriceNet: number }>) => ({
      totalGross: 0,
    })),
  };
  const billingService = {
    applySettlement: jest.fn(),
  };
  const planPriceVariants = {
    findByPlanId: jest.fn(async (): Promise<unknown[]> => []),
    findOne: jest.fn(async () => null),
    saveRun: jest.fn(),
  };
  const providerLocationsService = { getLocations: jest.fn(async () => [{ id: 'fsn1' }, { id: 'hel1' }]) };
  const planPrices = new PlanInfrastructurePriceService(
    planPriceVariants as never,
    providerServerTypesService as never,
    providerLocationsService as never,
  );
  const service = new ServicePlanPriceRecalcService(
    servicePlansRepository as never,
    subscriptionsRepository as never,
    subscriptionItemsRepository as never,
    subscriptionAddonsRepository as never,
    providerServerTypesService as never,
    pricingService,
    invoiceTaxContextService as never,
    taxCalculationService as never,
    billingService as never,
    planPrices,
  );
  const changedAt = new Date('2026-03-15T00:00:00.000Z');
  const runDate = '2026-03-15';
  const plan = {
    id: 'plan-1',
    name: 'Pro Cloud',
    basePrice: '10.0000',
    billInAdvance: true,
    autoRecalculatePriceDaily: false,
    billingIntervalType: BillingIntervalType.DAY,
    billingIntervalValue: 10,
    providerConfigDefaults: { serverType: 'cpx11' },
    allowedServerTypes: ['cpx11'],
    taxCategory: TaxCategory.STANDARD,
    serviceType: {
      provider: 'hetzner',
      providerDefaults: {},
    },
  };
  const subscription = {
    id: 'sub-1',
    number: 'SUB-1',
    planId: 'plan-1',
    userId: 'user-1',
    status: SubscriptionStatus.ACTIVE,
    currentPeriodStart: new Date('2026-03-10T00:00:00.000Z'),
    currentPeriodEnd: new Date('2026-03-20T00:00:00.000Z'),
    createdAt: new Date('2026-03-01T00:00:00.000Z'),
    updatedAt: new Date('2026-03-10T00:00:00.000Z'),
  };

  beforeEach(() => {
    jest.clearAllMocks();

    subscriptionsRepository.findEligibleForPriceRecalcByPlanId.mockResolvedValue([]);
    subscriptionItemsRepository.findBySubscription.mockResolvedValue([]);
    subscriptionAddonsRepository.findActiveBySubscriptionId.mockResolvedValue([]);
    invoiceTaxContextService.resolveForUser.mockResolvedValue({
      treatment: undefined,
      forceChargeNonEuIssuerEuB2b: false,
    });
    taxCalculationService.computeLines.mockImplementation(
      (lines: Array<{ quantity: number; unitPriceNet: number; taxCategory: string }>) => ({
        totalGross:
          Math.round(lines.reduce((sum, line) => sum + line.quantity * line.unitPriceNet * 1.2, 0) * 100) / 100,
      }),
    );
    billingService.applySettlement.mockResolvedValue('charged');
  });

  it('skips the plan when the live catalog price is unresolvable', async () => {
    providerServerTypesService.getServerTypes.mockResolvedValue([{ id: 'other', priceMonthly: 12 }]);

    const result = await service.processPlan(plan as never, runDate, changedAt);

    expect(result.planUpdated).toBe(false);
    expect(result.migrations).toEqual([]);
    expect(servicePlansRepository.update).not.toHaveBeenCalled();
  });

  it('keeps the last EUR price when a converted provider price has no exchange rate', async () => {
    providerServerTypesService.getServerTypes.mockResolvedValue([
      { id: 'cpx11', priceUnavailable: true, providerCurrency: 'USD', providerPriceMonthly: 12 },
    ]);

    const result = await service.processPlan(plan as never, runDate, changedAt);

    expect(result.planUpdated).toBe(false);
    expect(servicePlansRepository.update).not.toHaveBeenCalled();
    expect(result.migrations).toEqual([]);
  });

  it('ignores FX noise below the tolerance for converted catalogs only', async () => {
    const converted = { ...providerServerTypesService, isConvertedCatalog: jest.fn(() => true) };
    const fxService = new ServicePlanPriceRecalcService(
      servicePlansRepository as never,
      subscriptionsRepository as never,
      subscriptionItemsRepository as never,
      subscriptionAddonsRepository as never,
      converted as never,
      pricingService,
      invoiceTaxContextService as never,
      taxCalculationService as never,
      billingService as never,
      new PlanInfrastructurePriceService(planPriceVariants as never, converted as never, {} as never),
    );

    providerServerTypesService.getServerTypes.mockResolvedValue([{ id: 'cpx11', priceMonthly: 10.15 }]);
    await expect(fxService.processPlan(plan as never, runDate, changedAt)).resolves.toEqual(
      expect.objectContaining({ planUpdated: false, migrations: [] }),
    );
    expect(servicePlansRepository.update).not.toHaveBeenCalled();

    providerServerTypesService.getServerTypes.mockResolvedValue([{ id: 'cpx11', priceMonthly: 10.5 }]);
    await expect(fxService.processPlan(plan as never, runDate, changedAt)).resolves.toEqual(
      expect.objectContaining({ planUpdated: true }),
    );
    expect(servicePlansRepository.update).toHaveBeenCalledWith('plan-1', { basePrice: '10.5000' });

    // EUR catalogs keep following every change.
    servicePlansRepository.update.mockClear();
    providerServerTypesService.getServerTypes.mockResolvedValue([{ id: 'cpx11', priceMonthly: 10.15 }]);
    await expect(service.processPlan(plan as never, runDate, changedAt)).resolves.toEqual(
      expect.objectContaining({ planUpdated: true }),
    );
  });

  it('skips subscription settlement when the period price is unchanged', async () => {
    providerServerTypesService.getServerTypes.mockResolvedValue([{ id: 'cpx11', priceMonthly: 10 }]);
    subscriptionsRepository.findEligibleForPriceRecalcByPlanId.mockResolvedValue([subscription]);
    subscriptionItemsRepository.findBySubscription.mockResolvedValue([
      {
        id: 'item-1',
        subscriptionId: 'sub-1',
        configSnapshot: {
          serverType: 'cpx11',
          billingBasePrice: 10,
        },
        serviceType: {
          provider: 'hetzner',
          providerDefaults: {},
        },
      },
    ]);

    const result = await service.processPlan(plan as never, runDate, changedAt);

    expect(result.planUpdated).toBe(false);
    expect(result.migrations).toEqual([]);
    expect(billingService.applySettlement).not.toHaveBeenCalled();
    expect(subscriptionItemsRepository.updateConfigSnapshot).not.toHaveBeenCalled();
    expect(subscriptionsRepository.update).not.toHaveBeenCalled();
  });

  it('freezes the base price of older subscriptions without changing what they pay', async () => {
    providerServerTypesService.getServerTypes.mockResolvedValue([{ id: 'cpx11', priceMonthly: 10 }]);
    subscriptionsRepository.findEligibleForPriceRecalcByPlanId.mockResolvedValue([subscription]);
    subscriptionItemsRepository.findBySubscription.mockResolvedValue([
      {
        id: 'item-1',
        subscriptionId: 'sub-1',
        configSnapshot: { serverType: 'cpx11' },
        serviceType: { provider: 'hetzner', providerDefaults: {} },
      },
    ]);

    const result = await service.processPlan(plan as never, runDate, changedAt);

    expect(result.migrations).toEqual([]);
    expect(billingService.applySettlement).not.toHaveBeenCalled();
    expect(subscriptionItemsRepository.updateConfigSnapshot).toHaveBeenCalledWith(
      'item-1',
      expect.objectContaining({ billingBasePrice: 10 }),
    );
  });

  it('leaves subscriptions on the customer cloud price set alone: they never pay the server', async () => {
    providerServerTypesService.getServerTypes.mockResolvedValue([{ id: 'cpx11', priceMonthly: 12 }]);
    subscriptionsRepository.findEligibleForPriceRecalcByPlanId.mockResolvedValue([
      { ...subscription, priceVariant: 'customer_cloud' },
    ]);

    const result = await service.processPlan(
      { ...plan, customerCloudPricingMode: 'custom', customerCloudBasePrice: '3.0000' } as never,
      runDate,
      changedAt,
    );

    expect(result).toMatchObject({ planUpdated: true, migrations: [] });
    expect(subscriptionItemsRepository.findBySubscription).not.toHaveBeenCalled();
    expect(billingService.applySettlement).not.toHaveBeenCalled();
  });

  it('migrates eligible subscriptions when the live price changed', async () => {
    providerServerTypesService.getServerTypes.mockResolvedValue([{ id: 'cpx11', priceMonthly: 12 }]);
    subscriptionsRepository.findEligibleForPriceRecalcByPlanId.mockResolvedValue([subscription]);
    subscriptionItemsRepository.findBySubscription.mockResolvedValue([
      {
        id: 'item-1',
        subscriptionId: 'sub-1',
        configSnapshot: {
          serverType: 'cpx11',
          billingBasePrice: 10,
        },
        serviceType: {
          provider: 'hetzner',
          providerDefaults: {},
        },
      },
    ]);
    subscriptionAddonsRepository.findActiveBySubscriptionId.mockResolvedValue([
      {
        id: 'addon-1',
        subscriptionId: 'sub-1',
        unitPriceSnapshot: '5.0000',
      },
    ]);

    const result = await service.processPlan(plan as never, runDate, changedAt);

    expect(result.planUpdated).toBe(true);
    expect(servicePlansRepository.update).toHaveBeenCalledWith('plan-1', { basePrice: '12.0000' });
    expect(billingService.applySettlement).toHaveBeenCalledWith(
      expect.objectContaining({
        primarySourceRef: 'price_recalc:2026-03-15:sub-1',
        carrySourceRef: 'price_recalc:2026-03-15:sub-1:carry',
        snapshot: {
          currentPeriodNet: 15,
          periodDeltaNet: 2,
        },
      }),
    );
    expect(subscriptionItemsRepository.updateConfigSnapshot).toHaveBeenCalledWith(
      'item-1',
      expect.objectContaining({ billingBasePrice: 12 }),
    );
    expect(subscriptionsRepository.update).toHaveBeenCalledWith('sub-1', {
      statutoryWithdrawalRestartedAt: changedAt,
    });
    expect(result.migrations).toHaveLength(1);
    expect(result.migrations[0]).toEqual(
      expect.objectContaining({
        userId: 'user-1',
        subscriptionNumber: 'SUB-1',
        productName: 'Pro Cloud',
        oldNet: 15,
        oldTax: 3,
        oldTotal: 18,
        newNet: 17,
        newTax: 3.4,
        newTotal: 20.4,
        billingOutcome: 'charged',
      }),
    );
  });

  it('uses elapsed-delta credit when an unbilled period charge is still open', async () => {
    providerServerTypesService.getServerTypes.mockResolvedValue([{ id: 'cpx11', priceMonthly: 12 }]);
    subscriptionsRepository.findEligibleForPriceRecalcByPlanId.mockResolvedValue([subscription]);
    subscriptionItemsRepository.findBySubscription.mockResolvedValue([
      {
        id: 'item-1',
        subscriptionId: 'sub-1',
        configSnapshot: {
          serverType: 'cpx11',
          billingBasePrice: 10,
        },
        serviceType: {
          provider: 'hetzner',
          providerDefaults: {},
        },
      },
    ]);

    await service.processPlan(plan as never, runDate, changedAt);

    expect(billingService.applySettlement).toHaveBeenCalledWith(
      expect.objectContaining({
        snapshot: {
          currentPeriodNet: 10,
          periodDeltaNet: 2,
          // Half period elapsed; pending invoice uses new price so elapsed delta is credited.
        },
      }),
    );
  });

  describe('plans with several providers and regions', () => {
    const multiPlan = {
      ...plan,
      autoRecalculatePriceDaily: true,
      allowCustomerProviderSelection: true,
      allowCustomerLocationSelection: true,
      allowCustomerServerTypeSelection: true,
      allowedProviders: ['hetzner', 'vultr'],
      allowedServerTypes: ['cpx11', 'vc2-1c-1gb'],
      providerConfigDefaults: {
        serverTypeByProvider: { hetzner: 'cpx11', vultr: 'vc2-1c-1gb' },
        geographyByProvider: { hetzner: 'fsn1', vultr: 'fra' },
      },
      serviceType: { provider: 'hetzner', allowedProviders: ['hetzner', 'vultr'], providerDefaults: {} },
    };
    const item = (config: Record<string, unknown>) => ({
      id: 'item-1',
      configSnapshot: config,
      serviceType: multiPlan.serviceType,
    });

    beforeEach(() => {
      subscriptionsRepository.findEligibleForPriceRecalcByPlanId.mockResolvedValue([subscription]);
      providerServerTypesService.getServerTypes.mockImplementation(
        async (provider: string, _defaults: unknown, options?: { region?: string }) =>
          provider === 'vultr'
            ? [{ id: 'vc2-1c-1gb', priceMonthly: options?.region === 'fra' ? 5 : 6 }]
            : [{ id: 'cpx11', priceMonthly: options?.region === 'hel1' ? 11 : 10 }],
      );
      providerLocationsService.getLocations.mockResolvedValue([{ id: 'fsn1' }, { id: 'hel1' }]);
    });

    afterEach(() => providerServerTypesService.getServerTypes.mockReset());

    it('moves a subscription to the price of its own provider and region', async () => {
      subscriptionItemsRepository.findBySubscription.mockResolvedValue([
        item({ provider: 'vultr', region: 'sgp', serverType: 'vc2-1c-1gb', billingBasePrice: 5.2 }),
      ]);

      const result = await service.processPlan(multiPlan as never, runDate, changedAt);

      expect(result.migrations).toEqual([expect.objectContaining({ oldNet: 5.2, newNet: 6 })]);
      expect(subscriptionItemsRepository.updateConfigSnapshot).toHaveBeenCalledWith(
        'item-1',
        expect.objectContaining({ provider: 'vultr', billingBasePrice: 6 }),
      );
    });

    it('does not touch a subscription whose own price is unchanged', async () => {
      subscriptionItemsRepository.findBySubscription.mockResolvedValue([
        item({ provider: 'vultr', region: 'fra', serverType: 'vc2-1c-1gb', billingBasePrice: 5 }),
      ]);

      const result = await service.processPlan(multiPlan as never, runDate, changedAt);

      expect(result.migrations).toEqual([]);
      expect(billingService.applySettlement).not.toHaveBeenCalled();
      expect(subscriptionItemsRepository.updateConfigSnapshot).not.toHaveBeenCalled();
    });

    it('keeps the price when the server type disappeared from the catalog', async () => {
      subscriptionItemsRepository.findBySubscription.mockResolvedValue([
        item({ provider: 'hetzner', region: 'fsn1', serverType: 'cx11', billingBasePrice: 3 }),
      ]);

      const result = await service.processPlan(multiPlan as never, runDate, changedAt);

      expect(result.migrations).toEqual([]);
      expect(subscriptionItemsRepository.updateConfigSnapshot).not.toHaveBeenCalled();
    });

    it('previews the changes without writing, billing or announcing anything', async () => {
      subscriptionItemsRepository.findBySubscription.mockResolvedValue([
        item({ provider: 'vultr', region: 'sgp', serverType: 'vc2-1c-1gb', billingBasePrice: 5.2 }),
      ]);

      const preview = await service.previewPlan(multiPlan as never);

      expect(preview.subscriptions).toEqual([
        expect.objectContaining({ subscriptionId: 'sub-1', oldPeriodPriceNet: 5.2, newPeriodPriceNet: 6 }),
      ]);
      expect(planPriceVariants.saveRun).not.toHaveBeenCalled();
      expect(servicePlansRepository.update).not.toHaveBeenCalled();
      expect(subscriptionItemsRepository.updateConfigSnapshot).not.toHaveBeenCalled();
      expect(billingService.applySettlement).not.toHaveBeenCalled();
    });
  });

  describe('subscriptions with earlier terms of the plan', () => {
    const frozenPricing = { basePrice: '8.0000', marginPercent: null, marginFixed: '1', taxCategory: 'standard' };

    beforeEach(() => {
      jest.clearAllMocks();
      subscriptionItemsRepository.findBySubscription.mockResolvedValue([]);
      subscriptionAddonsRepository.findActiveBySubscriptionId.mockResolvedValue([]);
      subscriptionsRepository.findEligibleForPriceRecalcByPlanId.mockResolvedValue([
        { ...subscription, frozenPricing },
      ]);
    });

    it('a migration settles from the price they paid, not from the last plan price, and ends the terms', async () => {
      servicePlansRepository.findByIdOrThrow.mockResolvedValue({ ...plan, serviceType: null });

      const result = await service.processCommercialPlanUpdate({
        planId: 'plan-1',
        changeId: 'change-1',
        runDate,
        changedAt,
        previousPricing: {
          basePrice: '9.0000',
          marginPercent: null,
          marginFixed: null,
          taxCategory: 'standard',
        } as never,
      });

      expect(result.migrations[0]).toMatchObject({ oldNet: 9, newNet: 10 });
      expect(billingService.applySettlement).toHaveBeenCalledWith(
        expect.objectContaining({ snapshot: { currentPeriodNet: 9, periodDeltaNet: 1 } }),
      );
      expect(subscriptionsRepository.update).toHaveBeenLastCalledWith('sub-1', { frozenPricing: null });
    });

    it('the daily run keeps their margins', async () => {
      subscriptionItemsRepository.findBySubscription.mockResolvedValue([
        { id: 'item-1', configSnapshot: { serverType: 'cpx11', billingBasePrice: 8 } },
      ]);
      providerServerTypesService.getServerTypes.mockResolvedValue([{ id: 'cpx11', priceMonthly: 12 }]);

      const result = await service.processPlan({ ...plan, marginFixed: '5' } as never, runDate, changedAt);

      expect(result.migrations[0]).toMatchObject({ oldNet: 9, newNet: 13 });
      expect(subscriptionsRepository.update).toHaveBeenCalledWith(
        'sub-1',
        expect.objectContaining({ frozenPricing: { ...frozenPricing, basePrice: '12.0000' } }),
      );
    });
  });

  describe('daily currency price refresh (subscriptions in other currencies)', () => {
    const fx = { findRate: jest.fn() };
    const catalogPrices = { findForTargets: jest.fn() };
    const currencyService = new ServicePlanPriceRecalcService(
      servicePlansRepository as never,
      subscriptionsRepository as never,
      subscriptionItemsRepository as never,
      subscriptionAddonsRepository as never,
      providerServerTypesService as never,
      pricingService,
      invoiceTaxContextService as never,
      taxCalculationService as never,
      billingService as never,
      planPrices,
      new SubscriptionCurrencyPricingService(
        new CurrencyPricingService(catalogPrices as never, fx as never),
        pricingService,
        fx as never,
        providerServerTypesService as never,
      ),
    );
    const usdSubscription = { ...subscription, currency: 'USD', plan: { ...plan, serviceType: null } };

    function itemsWith(snapshot: Record<string, unknown> | null) {
      return [{ id: 'item-1', configSnapshot: snapshot ? { billingCurrencyPricing: snapshot } : {} }];
    }

    beforeEach(() => {
      subscriptionsRepository.findEligibleForCurrencyPriceRecalc.mockResolvedValue([usdSubscription]);
      catalogPrices.findForTargets.mockResolvedValue([]);
      fx.findRate.mockResolvedValue({ rate: 1.11, rateDate: runDate, source: 'ecb' });
      providerServerTypesService.getServerTypes.mockResolvedValue([]);
    });

    it('does nothing without subscriptions in other currencies (EUR-only tenants)', async () => {
      subscriptionsRepository.findEligibleForCurrencyPriceRecalc.mockResolvedValue([]);

      await expect(currencyService.processCurrencySubscriptions(runDate, changedAt)).resolves.toEqual([]);
      expect(fx.findRate).not.toHaveBeenCalled();
      expect(subscriptionItemsRepository.findBySubscription).not.toHaveBeenCalled();
    });

    it('ignores FX moves below the tolerance', async () => {
      subscriptionItemsRepository.findBySubscription.mockResolvedValue(
        itemsWith({ currency: 'USD', source: 'derived', rate: 1.1, rateDate: '2026-03-01' }),
      );

      await expect(currencyService.processCurrencySubscriptions(runDate, changedAt)).resolves.toEqual([]);
      expect(billingService.applySettlement).not.toHaveBeenCalled();
      expect(subscriptionItemsRepository.updateConfigSnapshot).not.toHaveBeenCalled();
    });

    it('moves a derived price to today rate once it moved by the tolerance and notifies in the currency', async () => {
      fx.findRate.mockResolvedValue({ rate: 1.2, rateDate: runDate, source: 'ecb' });
      subscriptionItemsRepository.findBySubscription.mockResolvedValue(
        itemsWith({ currency: 'USD', source: 'derived', rate: 1.1, rateDate: '2026-03-01' }),
      );

      const [migration] = await currencyService.processCurrencySubscriptions(runDate, changedAt);

      expect(billingService.applySettlement).toHaveBeenCalledWith(
        expect.objectContaining({
          snapshot: expect.objectContaining({ currentPeriodNet: 11, periodDeltaNet: 1 }),
          primarySourceRef: `price_recalc:currency:${runDate}:sub-1`,
          carrySourceRef: `price_recalc:currency:${runDate}:sub-1:carry`,
        }),
      );
      expect(subscriptionItemsRepository.updateConfigSnapshot).toHaveBeenCalledWith('item-1', {
        billingCurrencyPricing: { currency: 'USD', source: 'derived', rate: 1.2, rateDate: runDate },
      });
      expect(migration).toMatchObject({ currency: 'USD', oldNet: 11, newNet: 12, oldTotal: 13.2, newTotal: 14.4 });
    });

    it('applies an edited explicit price', async () => {
      catalogPrices.findForTargets.mockResolvedValue([{ targetId: 'plan-1', amount: '14.0000' }]);
      subscriptionItemsRepository.findBySubscription.mockResolvedValue(
        itemsWith({ currency: 'USD', source: 'explicit', rate: 1.1, rateDate: '2026-03-01', amount: 12 }),
      );

      const [migration] = await currencyService.processCurrencySubscriptions(runDate, changedAt);

      expect(migration).toMatchObject({ currency: 'USD', oldNet: 12, newNet: 14 });
    });

    it('an edited explicit price does not reach a subscription with frozen terms', async () => {
      subscriptionsRepository.findEligibleForCurrencyPriceRecalc.mockResolvedValue([
        { ...usdSubscription, frozenPricing: { basePrice: '10.0000', marginPercent: null, marginFixed: null } },
      ]);
      catalogPrices.findForTargets.mockResolvedValue([{ targetId: 'plan-1', amount: '14.0000' }]);
      subscriptionItemsRepository.findBySubscription.mockResolvedValue(
        itemsWith({ currency: 'USD', source: 'explicit', rate: 1.1, rateDate: '2026-03-01', amount: 12 }),
      );

      await expect(currencyService.processCurrencySubscriptions(runDate, changedAt)).resolves.toEqual([]);
      expect(billingService.applySettlement).not.toHaveBeenCalled();
      expect(subscriptionItemsRepository.updateConfigSnapshot).not.toHaveBeenCalled();
    });

    it('never refreshes negotiated (offer) prices', async () => {
      subscriptionItemsRepository.findBySubscription.mockResolvedValue(
        itemsWith({ currency: 'USD', source: 'fixed', rate: 1.1, rateDate: null, amount: 9, eurBase: 10 }),
      );

      await expect(currencyService.processCurrencySubscriptions(runDate, changedAt)).resolves.toEqual([]);
      expect(fx.findRate).not.toHaveBeenCalled();
    });

    it('freezes a missing snapshot silently and keeps prices without a rate', async () => {
      subscriptionItemsRepository.findBySubscription.mockResolvedValue(itemsWith(null));

      await expect(currencyService.processCurrencySubscriptions(runDate, changedAt)).resolves.toEqual([]);
      expect(subscriptionItemsRepository.updateConfigSnapshot).toHaveBeenCalledWith('item-1', {
        billingCurrencyPricing: { currency: 'USD', source: 'derived', rate: 1.11, rateDate: runDate },
      });
      expect(billingService.applySettlement).not.toHaveBeenCalled();

      subscriptionItemsRepository.updateConfigSnapshot.mockClear();
      fx.findRate.mockResolvedValue(null);

      await expect(currencyService.processCurrencySubscriptions(runDate, changedAt)).resolves.toEqual([]);
      expect(subscriptionItemsRepository.updateConfigSnapshot).not.toHaveBeenCalled();
    });

    it('plan price migration applies an edited explicit price and keeps derived prices at the frozen rate', async () => {
      (servicePlansRepository as Record<string, unknown>)['findByIdOrThrow'] = jest.fn().mockResolvedValue(plan);
      subscriptionsRepository.findEligibleForPriceRecalcByPlanId.mockResolvedValue([
        { ...subscription, currency: 'USD' },
      ]);
      catalogPrices.findForTargets.mockResolvedValue([{ targetId: 'plan-1', amount: '15.0000' }]);
      subscriptionItemsRepository.findBySubscription.mockResolvedValue(
        itemsWith({ currency: 'USD', source: 'explicit', rate: 1.1, rateDate: '2026-03-01', amount: 12 }),
      );

      const unchangedEur = { basePrice: '10.0000', marginPercent: null, marginFixed: null, taxCategory: 'standard' };
      const explicitResult = await currencyService.processCommercialPlanUpdate({
        planId: 'plan-1',
        changeId: 'change-1',
        runDate,
        changedAt,
        previousPricing: unchangedEur as never,
      });

      expect(explicitResult.migrations[0]).toMatchObject({ currency: 'USD', oldNet: 12, newNet: 15 });
      expect(subscriptionItemsRepository.updateConfigSnapshot).toHaveBeenCalledWith('item-1', {
        billingCurrencyPricing: expect.objectContaining({ source: 'explicit', amount: 15 }),
      });

      subscriptionItemsRepository.updateConfigSnapshot.mockClear();
      catalogPrices.findForTargets.mockResolvedValue([]);
      fx.findRate.mockResolvedValue({ rate: 1.5, rateDate: runDate, source: 'ecb' });
      subscriptionItemsRepository.findBySubscription.mockResolvedValue(
        itemsWith({ currency: 'USD', source: 'derived', rate: 1.1, rateDate: '2026-03-01' }),
      );

      // EUR base 8 → 10: derived follows at the frozen 1.1 (8.80 → 11.00), not today's 1.5.
      const derivedResult = await currencyService.processCommercialPlanUpdate({
        planId: 'plan-1',
        changeId: 'change-2',
        runDate,
        changedAt,
        previousPricing: { ...unchangedEur, basePrice: '8.0000' } as never,
      });

      expect(derivedResult.migrations[0]).toMatchObject({ currency: 'USD', oldNet: 8.8, newNet: 11 });
      expect(subscriptionItemsRepository.updateConfigSnapshot).not.toHaveBeenCalled();
    });

    it('prices provider recalculation of a USD subscription at its frozen rate', async () => {
      subscriptionsRepository.findEligibleForPriceRecalcByPlanId.mockResolvedValue([
        { ...subscription, currency: 'USD' },
      ]);
      subscriptionItemsRepository.findBySubscription.mockResolvedValue([
        {
          id: 'item-1',
          configSnapshot: {
            serverType: 'cpx11',
            billingBasePrice: 10,
            billingCurrencyPricing: { currency: 'USD', source: 'derived', rate: 1.1, rateDate: '2026-03-01' },
          },
        },
      ]);
      providerServerTypesService.getServerTypes.mockResolvedValue([{ id: 'cpx11', priceMonthly: 12 }]);

      const result = await currencyService.processPlan(plan as never, runDate, changedAt);

      expect(result.migrations[0]).toMatchObject({ currency: 'USD', oldNet: 11, newNet: 13.2 });
    });
  });
});
