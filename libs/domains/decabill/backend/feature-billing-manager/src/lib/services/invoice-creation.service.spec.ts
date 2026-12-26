import { EMPTY_CUSTOMER_REFERENCES } from '../utils/customer-reference.utils';

import { InvoiceCreationService } from './invoice-creation.service';
import { ProviderCatalogUnavailableException } from './provider-server-types.service';
import { SubscriptionChargePeriodService } from './subscription-charge-period.service';

describe('InvoiceCreationService', () => {
  const subscriptionItemsRepository = { findBySubscription: jest.fn().mockResolvedValue([]) } as any;
  const providerServerTypesService = { getServerTypes: jest.fn().mockResolvedValue([]) } as any;
  const defaultPromotionApplicationService = {
    calculatePromotions: jest.fn().mockResolvedValue({ discountLines: [], applications: [], redemptionUpdates: [] }),
    commitRedemptionUpdates: jest.fn().mockResolvedValue(undefined),
    commitRedemptionUpdatesWithRollback: jest.fn().mockResolvedValue([]),
    rollbackRedemptionUpdates: jest.fn().mockResolvedValue(undefined),
  };

  function createChargePeriodService(
    invoicesRepository: { findLatestBySubscription: jest.Mock } = {
      findLatestBySubscription: jest.fn().mockResolvedValue(null),
    },
    itemsRepository = subscriptionItemsRepository,
  ) {
    return new SubscriptionChargePeriodService(invoicesRepository as any, itemsRepository, {
      // The last charge ended with the last invoice in these tests.
      findChargedUntil: async () => (await invoicesRepository.findLatestBySubscription())?.createdAt ?? null,
      hasBilledPeriodCharge: jest.fn().mockResolvedValue(false),
    } as any);
  }

  function createService(
    deps: {
      subscriptionsRepository?: any;
      plansRepository?: any;
      pricingService?: any;
      invoiceService?: any;
      usageRecordsRepository?: any;
      openPositionsRepository?: any;
      itemsRepository?: any;
      invoicesRepository?: any;
      promotionApplicationService?: any;
      subscriptionChargePeriodService?: SubscriptionChargePeriodService;
      taxCalculationService?: any;
      invoiceTaxContextService?: any;
      subscriptionAddonsRepository?: any;
      meterBillingService?: any;
      languages?: any;
    } = {},
  ) {
    const invoicesRepository =
      deps.invoicesRepository ?? ({ findLatestBySubscription: jest.fn().mockResolvedValue(null) } as any);
    const itemsRepository = deps.itemsRepository ?? subscriptionItemsRepository;
    const taxCalculationService =
      deps.taxCalculationService ??
      ({
        computeLines: jest.fn().mockImplementation((lineInputs: { quantity: number; unitPriceNet: number }[]) => {
          const subtotalNet = lineInputs.reduce((sum, line) => sum + line.quantity * line.unitPriceNet, 0);
          const rounded = Math.round(subtotalNet * 100) / 100;

          return {
            subtotalNet: rounded,
            taxTotal: 0,
            totalGross: rounded,
            lines: [],
            taxBreakdown: [],
          };
        }),
      } as any);
    const invoiceTaxContextService =
      deps.invoiceTaxContextService ??
      ({
        resolveForUser: jest.fn().mockResolvedValue({
          treatment: { taxMode: 'domestic_vat', taxCountryCode: 'DE', chargeVat: true },
          forceChargeNonEuIssuerEuB2b: false,
        }),
      } as any);
    const inventoryWithdrawalRequests = { raiseForSubscriptionPeriod: jest.fn().mockResolvedValue(undefined) };
    // Positions without references of their own are grouped by their subscription's references.
    const subscriptionsRepository = {
      findByIdOrThrow: jest.fn().mockResolvedValue({}),
      ...deps.subscriptionsRepository,
    };

    return new InvoiceCreationService(
      subscriptionsRepository as any,
      deps.plansRepository ?? ({} as any),
      deps.pricingService ?? ({} as any),
      deps.invoiceService ?? ({} as any),
      { findBySubscriptionId: jest.fn().mockResolvedValue([]), ...deps.usageRecordsRepository } as any,
      {
        findUnbilledPeriodCharges: jest.fn().mockResolvedValue([]),
        markPeriodChargeBilled: jest.fn().mockResolvedValue(undefined),
        create: jest.fn().mockResolvedValue({}),
        markManyBilled: jest.fn().mockResolvedValue(undefined),
        ...deps.openPositionsRepository,
      } as any,
      itemsRepository,
      providerServerTypesService,
      deps.promotionApplicationService ?? defaultPromotionApplicationService,
      deps.subscriptionChargePeriodService ?? createChargePeriodService(invoicesRepository, itemsRepository),
      taxCalculationService,
      invoiceTaxContextService,
      deps.subscriptionAddonsRepository ??
        ({
          findBillableBySubscriptionId: jest.fn().mockResolvedValue([]),
        } as any),
      deps.meterBillingService ??
        ({
          hasAnyMeterAttachments: jest.fn().mockResolvedValue(false),
          buildMeterChargeLines: jest.fn().mockResolvedValue([]),
        } as any),
      inventoryWithdrawalRequests as any,
      undefined,
      undefined,
      deps.languages,
    );
  }

  it('never invoices a plan billed in advance up to today: its open position carries the period already', async () => {
    const invoiceService = { createAndIssue: jest.fn() };
    const service = createService({
      subscriptionsRepository: {
        findByIdOrThrow: jest.fn().mockResolvedValue({ id: 'sub-1', userId: 'user-1', planId: 'plan-1' }),
      },
      plansRepository: {
        findByIdOrThrow: jest
          .fn()
          .mockResolvedValue({ id: 'plan-1', billInAdvance: true, billingIntervalType: 'month' }),
      },
      invoiceService,
    });

    await expect(service.createInvoice('sub-1', 'user-1')).rejects.toThrow('invoiced from their open position');
    await expect(
      service.createInvoice('sub-1', 'user-1', undefined, { skipIfNoBillableAmount: true }),
    ).resolves.toBeUndefined();
    expect(invoiceService.createAndIssue).not.toHaveBeenCalled();
  });

  it('creates invoice for subscription', async () => {
    const subscriptionsRepository = {
      findByIdOrThrow: jest.fn().mockResolvedValue({
        id: 'sub-1',
        userId: 'user-1',
        planId: 'plan-1',
        createdAt: new Date('2024-01-01T00:00:00Z'),
      }),
    } as any;
    const plansRepository = {
      findByIdOrThrow: jest.fn().mockResolvedValue({
        id: 'plan-1',
        basePrice: '10',
        marginPercent: '0',
        marginFixed: '0',
        billingIntervalType: 'day',
        billInAdvance: false,
        autoRecalculatePriceDaily: false,
        billingIntervalValue: 1,
        billingDayOfMonth: undefined,
      }),
    } as any;
    const pricingService = { calculate: jest.fn().mockReturnValue({ totalPrice: 10 }) } as any;
    const invoiceService = {
      createAndIssue: jest.fn().mockResolvedValue({
        invoiceRefId: 'ref-1',
        invoiceNumber: 'INV-2026-00001',
      }),
    } as any;
    const usageRecordsRepository = { findLatestForSubscription: jest.fn().mockResolvedValue(null) } as any;
    const openPositionsRepository = { markBilled: jest.fn().mockResolvedValue({}) } as any;
    const service = createService({
      subscriptionsRepository,
      plansRepository,
      pricingService,
      invoiceService,
      usageRecordsRepository,
      openPositionsRepository,
    });
    const result = await service.createInvoice('sub-1', 'user-1', 'Test');

    expect(invoiceService.createAndIssue).toHaveBeenCalled();
    expect(result).toEqual({
      invoiceRefId: 'ref-1',
      invoiceNumber: 'INV-2026-00001',
    });
  });

  it('generates the line texts in the customer language and freezes it on the invoice', async () => {
    const languages = { forCustomer: jest.fn().mockResolvedValue('de') };
    const subscriptionsRepository = {
      findByIdOrThrow: jest.fn().mockResolvedValue({
        id: 'sub-1',
        userId: 'user-1',
        planId: 'plan-1',
        createdAt: new Date('2024-01-01T00:00:00Z'),
      }),
    } as any;
    const plansRepository = {
      findByIdOrThrow: jest.fn().mockResolvedValue({
        id: 'plan-1',
        basePrice: '10',
        marginPercent: '0',
        marginFixed: '0',
        billingIntervalType: 'day',
        billInAdvance: false,
        autoRecalculatePriceDaily: false,
        billingIntervalValue: 1,
        billingDayOfMonth: undefined,
      }),
    } as any;
    const invoiceService = {
      createAndIssue: jest.fn().mockResolvedValue({ invoiceRefId: 'ref-1', invoiceNumber: 'INV-2026-00001' }),
    } as any;
    const meterBillingService = {
      hasAnyMeterAttachments: jest.fn().mockResolvedValue(true),
      buildMeterChargeLines: jest.fn().mockResolvedValue([]),
    };
    const service = createService({
      subscriptionsRepository,
      plansRepository,
      pricingService: { calculate: jest.fn().mockReturnValue({ totalPrice: 10 }) },
      invoiceService,
      usageRecordsRepository: { findLatestForSubscription: jest.fn().mockResolvedValue(null) },
      openPositionsRepository: { markBilled: jest.fn().mockResolvedValue({}) },
      subscriptionAddonsRepository: {
        findBillableBySubscriptionId: jest
          .fn()
          .mockResolvedValue([{ addonId: 'addon-1', addonNameSnapshot: 'Backup', unitPriceSnapshot: '1000' }]),
      },
      meterBillingService,
      languages,
    });

    await service.createInvoice('sub-1', 'user-1');

    expect(languages.forCustomer).toHaveBeenCalledWith('user-1');
    expect(meterBillingService.buildMeterChargeLines).toHaveBeenCalledWith(expect.objectContaining({ language: 'de' }));
    expect(defaultPromotionApplicationService.calculatePromotions).toHaveBeenCalledWith(
      expect.objectContaining({ language: 'de' }),
    );

    const params = invoiceService.createAndIssue.mock.calls[0][0];

    expect(params.language).toBe('de');
    expect(params.lineInputs[0].description).toBe('Abonnemententgelt');
    expect(params.lineInputs.map((line: { description: string }) => line.description)).toEqual(
      expect.arrayContaining(['Zusatzleistung: Backup']),
    );
  });

  it('calculates partial base amount since last invoice for manual billing', async () => {
    const lastInvoiceAt = new Date('2024-01-01T00:00:00Z');
    const billUntil = new Date('2024-01-02T12:00:00Z'); // 1.5 days
    const subscriptionsRepository = {
      findByIdOrThrow: jest.fn().mockResolvedValue({
        id: 'sub-1',
        userId: 'user-1',
        planId: 'plan-1',
        createdAt: new Date('2023-12-31T00:00:00Z'),
      }),
    } as any;
    const plansRepository = {
      findByIdOrThrow: jest.fn().mockResolvedValue({
        id: 'plan-1',
        basePrice: '10',
        marginPercent: '0',
        marginFixed: '0',
        billingIntervalType: 'day',
        billInAdvance: false,
        autoRecalculatePriceDaily: false,
        billingIntervalValue: 1,
        billingDayOfMonth: undefined,
      }),
    } as any;
    const pricingService = { calculate: jest.fn().mockReturnValue({ totalPrice: 20 }) } as any;
    const invoiceService = { createAndIssue: jest.fn().mockResolvedValue({}) } as any;
    const usageRecordsRepository = { findLatestForSubscription: jest.fn().mockResolvedValue(null) } as any;
    const invoicesRepository = {
      findLatestBySubscription: jest.fn().mockResolvedValue({ createdAt: lastInvoiceAt }),
    } as any;
    const openPositionsRepository = { markBilled: jest.fn().mockResolvedValue({}) } as any;
    const service = createService({
      subscriptionsRepository,
      plansRepository,
      pricingService,
      invoiceService,
      usageRecordsRepository,
      openPositionsRepository,
      invoicesRepository,
    });

    await service.createInvoice('sub-1', 'user-1', 'Manual', { billUntil });

    expect(invoiceService.createAndIssue).toHaveBeenCalledWith({
      subscriptionId: 'sub-1',
      userId: 'user-1',
      lineInputs: [expect.objectContaining({ description: 'Manual', unitPriceNet: 30 })],
      promotionApplications: [],
      language: 'en',
      servicePeriod: { start: lastInvoiceAt, end: billUntil },
    });
  });

  it('does not bill beyond subscription end when cancelEffectiveAt is in the past', async () => {
    const lastInvoiceAt = new Date('2024-01-01T00:00:00Z');
    const billUntil = new Date('2024-01-20T00:00:00Z');
    const subscriptionsRepository = {
      findByIdOrThrow: jest.fn().mockResolvedValue({
        id: 'sub-1',
        userId: 'user-1',
        planId: 'plan-1',
        createdAt: new Date('2023-12-31T00:00:00Z'),
        cancelEffectiveAt: new Date('2024-01-10T00:00:00Z'),
      }),
    } as any;
    const plansRepository = {
      findByIdOrThrow: jest.fn().mockResolvedValue({
        id: 'plan-1',
        basePrice: '10',
        marginPercent: '0',
        marginFixed: '0',
        billingIntervalType: 'day',
        billInAdvance: false,
        autoRecalculatePriceDaily: false,
        billingIntervalValue: 1,
        billingDayOfMonth: undefined,
      }),
    } as any;
    const pricingService = { calculate: jest.fn().mockReturnValue({ totalPrice: 10 }) } as any;
    const invoiceService = { createAndIssue: jest.fn().mockResolvedValue({}) } as any;
    const usageRecordsRepository = { findLatestForSubscription: jest.fn().mockResolvedValue(null) } as any;
    const invoicesRepository = {
      findLatestBySubscription: jest.fn().mockResolvedValue({ createdAt: lastInvoiceAt }),
    } as any;
    const openPositionsRepository = { markBilled: jest.fn().mockResolvedValue({}) } as any;
    const service = createService({
      subscriptionsRepository,
      plansRepository,
      pricingService,
      invoiceService,
      usageRecordsRepository,
      openPositionsRepository,
      invoicesRepository,
    });

    await service.createInvoice('sub-1', 'user-1', 'Final', { billUntil });

    // From 2024-01-01 to 2024-01-10 is 9 full days, so 9 * 10
    expect(invoiceService.createAndIssue).toHaveBeenCalledWith({
      subscriptionId: 'sub-1',
      userId: 'user-1',
      lineInputs: [expect.objectContaining({ description: 'Final', unitPriceNet: 90 })],
      promotionApplications: [],
      language: 'en',
      servicePeriod: { start: lastInvoiceAt, end: new Date('2024-01-10T00:00:00Z') },
    });
  });

  it('charges usage without a meter once, in the period it was reported for', async () => {
    const service = createService({
      usageRecordsRepository: {
        findBySubscriptionId: jest.fn().mockResolvedValue([
          { periodEnd: new Date('2024-01-20'), usagePayload: { totalCost: 5 } },
          { periodEnd: new Date('2023-12-20'), usagePayload: { totalCost: 99 } },
          { periodEnd: new Date('2024-01-21'), meterId: 'm', usagePayload: { totalCost: 7 } },
        ]),
      },
    });
    const usage = (start: string, end: string) =>
      (service as any).legacyUsageCost('sub-1', {
        periods: [],
        periodStart: new Date(start),
        periodEnd: new Date(end),
      });

    await expect(usage('2024-01-01', '2024-02-01')).resolves.toBe(5);
    await expect(usage('2024-02-01', '2024-03-01')).resolves.toBe(0);
  });

  it('skips invoice when total is below minimum and skipIfNoBillableAmount is true', async () => {
    const subscriptionsRepository = {
      findByIdOrThrow: jest.fn().mockResolvedValue({
        id: 'sub-1',
        userId: 'user-1',
        planId: 'plan-1',
        createdAt: new Date('2024-01-01T00:00:00Z'),
      }),
    } as any;
    const plansRepository = {
      findByIdOrThrow: jest.fn().mockResolvedValue({
        id: 'plan-1',
        basePrice: '10',
        marginPercent: '0',
        marginFixed: '0',
        billingIntervalType: 'day',
        billInAdvance: false,
        autoRecalculatePriceDaily: false,
        billingIntervalValue: 1,
        billingDayOfMonth: undefined,
      }),
    } as any;
    const pricingService = { calculate: jest.fn().mockReturnValue({ totalPrice: 10 }) } as any;
    const invoiceService = { createAndIssue: jest.fn().mockResolvedValue({}) } as any;
    const usageRecordsRepository = { findLatestForSubscription: jest.fn().mockResolvedValue(null) } as any;
    const openPositionsRepository = { markBilled: jest.fn().mockResolvedValue({}) } as any;
    const subscriptionChargePeriodService = {
      resolveChargePeriod: jest.fn().mockResolvedValue({
        baseAmount: 0.005,
        units: 1,
        periods: [],
        periodStart: new Date('2024-01-01T00:00:00Z'),
        periodEnd: new Date('2024-01-01T00:02:00Z'),
      }),
    } as unknown as SubscriptionChargePeriodService;
    const service = createService({
      subscriptionsRepository,
      plansRepository,
      pricingService,
      invoiceService,
      usageRecordsRepository,
      openPositionsRepository,
      subscriptionChargePeriodService,
    });
    const result = await service.createInvoice('sub-1', 'user-1', 'Tiny', {
      billUntil: new Date('2024-01-01T00:02:00Z'),
      skipIfNoBillableAmount: true,
    });

    expect(result).toBeUndefined();
    expect(invoiceService.createAndIssue).not.toHaveBeenCalled();
  });

  it('throws when total is below minimum and skipIfNoBillableAmount is false', async () => {
    const subscriptionsRepository = {
      findByIdOrThrow: jest.fn().mockResolvedValue({
        id: 'sub-1',
        userId: 'user-1',
        planId: 'plan-1',
        createdAt: new Date('2024-01-01T00:00:00Z'),
      }),
    } as any;
    const plansRepository = {
      findByIdOrThrow: jest.fn().mockResolvedValue({
        id: 'plan-1',
        basePrice: '10',
        marginPercent: '0',
        marginFixed: '0',
        billingIntervalType: 'day',
        billInAdvance: false,
        autoRecalculatePriceDaily: false,
        billingIntervalValue: 1,
        billingDayOfMonth: undefined,
      }),
    } as any;
    const pricingService = { calculate: jest.fn().mockReturnValue({ totalPrice: 10 }) } as any;
    const invoiceService = { createAndIssue: jest.fn().mockResolvedValue({}) } as any;
    const usageRecordsRepository = { findLatestForSubscription: jest.fn().mockResolvedValue(null) } as any;
    const openPositionsRepository = { markBilled: jest.fn().mockResolvedValue({}) } as any;
    const subscriptionChargePeriodService = {
      resolveChargePeriod: jest.fn().mockResolvedValue({
        baseAmount: 0.005,
        units: 1,
        periods: [],
        periodStart: new Date('2024-01-01T00:00:00Z'),
        periodEnd: new Date('2024-01-01T00:02:00Z'),
      }),
    } as unknown as SubscriptionChargePeriodService;
    const service = createService({
      subscriptionsRepository,
      plansRepository,
      pricingService,
      invoiceService,
      usageRecordsRepository,
      openPositionsRepository,
      subscriptionChargePeriodService,
    });

    await expect(
      service.createInvoice('sub-1', 'user-1', 'Tiny', {
        billUntil: new Date('2024-01-01T00:02:00Z'),
      }),
    ).rejects.toThrow('No billable amount since last invoice');

    expect(invoiceService.createAndIssue).not.toHaveBeenCalled();
  });

  it('throws when createInvoice payable gross is below checkout minimum', async () => {
    const subscriptionsRepository = {
      findByIdOrThrow: jest.fn().mockResolvedValue({
        id: 'sub-1',
        userId: 'user-1',
        planId: 'plan-1',
        createdAt: new Date('2024-01-01T00:00:00Z'),
      }),
    } as any;
    const plansRepository = {
      findByIdOrThrow: jest.fn().mockResolvedValue({
        id: 'plan-1',
        basePrice: '10',
        marginPercent: '0',
        marginFixed: '0',
        billingIntervalType: 'day',
        billInAdvance: false,
        autoRecalculatePriceDaily: false,
        billingIntervalValue: 1,
        billingDayOfMonth: undefined,
      }),
    } as any;
    const pricingService = { calculate: jest.fn().mockReturnValue({ totalPrice: 10 }) } as any;
    const invoiceService = { createAndIssue: jest.fn().mockResolvedValue({}) } as any;
    const usageRecordsRepository = { findLatestForSubscription: jest.fn().mockResolvedValue(null) } as any;
    const openPositionsRepository = { markBilled: jest.fn().mockResolvedValue({}) } as any;
    const subscriptionChargePeriodService = {
      resolveChargePeriod: jest.fn().mockResolvedValue({
        baseAmount: 0.5,
        units: 1,
        periods: [],
        periodStart: new Date('2024-01-01T00:00:00Z'),
        periodEnd: new Date('2024-01-01T00:02:00Z'),
      }),
    } as unknown as SubscriptionChargePeriodService;
    const service = createService({
      subscriptionsRepository,
      plansRepository,
      pricingService,
      invoiceService,
      usageRecordsRepository,
      openPositionsRepository,
      subscriptionChargePeriodService,
    });

    await expect(
      service.createInvoice('sub-1', 'user-1', 'Below min', {
        billUntil: new Date('2024-01-01T00:02:00Z'),
      }),
    ).rejects.toThrow(/below the minimum payment amount/);

    expect(invoiceService.createAndIssue).not.toHaveBeenCalled();
  });

  it('skips createInvoice when below checkout minimum and skipIfNoBillableAmount is true', async () => {
    const subscriptionsRepository = {
      findByIdOrThrow: jest.fn().mockResolvedValue({
        id: 'sub-1',
        userId: 'user-1',
        planId: 'plan-1',
        createdAt: new Date('2024-01-01T00:00:00Z'),
      }),
    } as any;
    const plansRepository = {
      findByIdOrThrow: jest.fn().mockResolvedValue({
        id: 'plan-1',
        basePrice: '10',
        marginPercent: '0',
        marginFixed: '0',
        billingIntervalType: 'day',
        billInAdvance: false,
        autoRecalculatePriceDaily: false,
        billingIntervalValue: 1,
        billingDayOfMonth: undefined,
      }),
    } as any;
    const pricingService = { calculate: jest.fn().mockReturnValue({ totalPrice: 10 }) } as any;
    const invoiceService = { createAndIssue: jest.fn().mockResolvedValue({}) } as any;
    const usageRecordsRepository = { findLatestForSubscription: jest.fn().mockResolvedValue(null) } as any;
    const openPositionsRepository = { markBilled: jest.fn().mockResolvedValue({}) } as any;
    const subscriptionChargePeriodService = {
      resolveChargePeriod: jest.fn().mockResolvedValue({
        baseAmount: 0.5,
        units: 1,
        periods: [],
        periodStart: new Date('2024-01-01T00:00:00Z'),
        periodEnd: new Date('2024-01-01T00:02:00Z'),
      }),
    } as unknown as SubscriptionChargePeriodService;
    const service = createService({
      subscriptionsRepository,
      plansRepository,
      pricingService,
      invoiceService,
      usageRecordsRepository,
      openPositionsRepository,
      subscriptionChargePeriodService,
    });
    const result = await service.createInvoice('sub-1', 'user-1', 'Below min', {
      billUntil: new Date('2024-01-01T00:02:00Z'),
      skipIfNoBillableAmount: true,
    });

    expect(result).toBeUndefined();
    expect(invoiceService.createAndIssue).not.toHaveBeenCalled();
  });

  describe('createAccumulatedInvoice', () => {
    const subscriptionBase = {
      id: 'sub-1',
      userId: 'user-1',
      planId: 'plan-1',
      createdAt: new Date('2024-01-01T00:00:00Z'),
    };
    const planBase = {
      id: 'plan-1',
      basePrice: '10',
      marginPercent: '0',
      marginFixed: '0',
      billingIntervalType: 'day',
      billInAdvance: false,
      autoRecalculatePriceDaily: false,
      billingIntervalValue: 1,
      billingDayOfMonth: undefined,
      taxCategory: 'standard',
    };

    it('creates one invoice with multiple line items and marks all positions billed', async () => {
      const positions = [
        {
          id: 'pos-1',
          subscriptionId: 'sub-1',
          userId: 'user-1',
          description: 'Subscription 123',
          billUntil: new Date('2024-02-01'),
          skipIfNoBillableAmount: true,
        },
        {
          id: 'pos-2',
          subscriptionId: 'sub-2',
          userId: 'user-1',
          description: 'Subscription 456',
          billUntil: new Date('2024-02-01'),
          skipIfNoBillableAmount: true,
        },
      ] as any;
      const subscriptionsRepository = {
        findByIdOrThrow: jest
          .fn()
          .mockImplementation((id: string) => Promise.resolve({ ...subscriptionBase, id, planId: 'plan-1' })),
      } as any;
      const plansRepository = { findByIdOrThrow: jest.fn().mockResolvedValue(planBase) } as any;
      const pricingService = { calculate: jest.fn().mockReturnValue({ totalPrice: 10 }) } as any;
      const invoiceService = {
        createAndIssue: jest.fn().mockResolvedValue({ invoiceRefId: 'ref-1' }),
      } as any;
      const usageRecordsRepository = { findLatestForSubscription: jest.fn().mockResolvedValue(null) } as any;
      const openPositionsRepository = { markManyBilled: jest.fn(), markPeriodChargeBilled: jest.fn() } as any;
      const service = createService({
        subscriptionsRepository,
        plansRepository,
        pricingService,
        invoiceService,
        usageRecordsRepository,
        openPositionsRepository,
      });
      const result = await service.createAccumulatedInvoice('user-1', positions);

      expect(result).toEqual({ invoiceRefId: 'ref-1' });
      expect(invoiceService.createAndIssue).toHaveBeenCalledTimes(1);
      expect(invoiceService.createAndIssue).toHaveBeenCalledWith({
        subscriptionId: 'sub-1',
        userId: 'user-1',
        lineInputs: expect.arrayContaining([
          expect.objectContaining({ description: 'Subscription 123' }),
          expect.objectContaining({ description: 'Subscription 456' }),
        ]),
        promotionApplications: [],
        customerReferences: EMPTY_CUSTOMER_REFERENCES,
        language: 'en',
        servicePeriod: { start: new Date('2024-01-01'), end: new Date('2024-02-01') },
      });
      expect(openPositionsRepository.markPeriodChargeBilled).toHaveBeenCalledWith('pos-1', 'ref-1', expect.any(Date));
      expect(openPositionsRepository.markPeriodChargeBilled).toHaveBeenCalledWith('pos-2', 'ref-1', expect.any(Date));
    });

    it('creates one line item per subscription when duplicate open positions exist', async () => {
      const positions = [
        {
          id: 'pos-1',
          subscriptionId: 'sub-1',
          userId: 'user-1',
          description: 'Subscription 123',
          billUntil: new Date('2024-01-01'),
          skipIfNoBillableAmount: true,
        },
        {
          id: 'pos-2',
          subscriptionId: 'sub-1',
          userId: 'user-1',
          description: 'Subscription 123',
          billUntil: new Date('2024-02-01'),
          skipIfNoBillableAmount: true,
        },
      ] as any;
      const subscriptionsRepository = {
        findByIdOrThrow: jest.fn().mockResolvedValue({ ...subscriptionBase, id: 'sub-1' }),
      } as any;
      const plansRepository = { findByIdOrThrow: jest.fn().mockResolvedValue(planBase) } as any;
      const pricingService = { calculate: jest.fn().mockReturnValue({ totalPrice: 10 }) } as any;
      const invoiceService = {
        createAndIssue: jest.fn().mockResolvedValue({ invoiceRefId: 'ref-1' }),
      } as any;
      const usageRecordsRepository = { findLatestForSubscription: jest.fn().mockResolvedValue(null) } as any;
      const openPositionsRepository = { markManyBilled: jest.fn(), markPeriodChargeBilled: jest.fn() } as any;
      const service = createService({
        subscriptionsRepository,
        plansRepository,
        pricingService,
        invoiceService,
        usageRecordsRepository,
        openPositionsRepository,
      });

      (service as any).getBillableChargeForGroup = jest.fn().mockResolvedValue({
        amount: 10,
        chargePeriod: {
          baseAmount: 10,
          units: 1,
          periods: [],
          periodStart: new Date('2024-01-01'),
          periodEnd: new Date('2024-02-01'),
        },
      });

      await service.createAccumulatedInvoice('user-1', positions);

      expect(invoiceService.createAndIssue).toHaveBeenCalledWith(
        expect.objectContaining({
          lineInputs: [expect.objectContaining({ unitPriceNet: 10 })],
          promotionApplications: [],
        }),
      );
      expect(invoiceService.createAndIssue.mock.calls[0][0].lineInputs).toHaveLength(1);
      expect(openPositionsRepository.markPeriodChargeBilled).toHaveBeenCalledWith('pos-1', 'ref-1', expect.any(Date));
      expect(openPositionsRepository.markPeriodChargeBilled).toHaveBeenCalledWith('pos-2', 'ref-1', expect.any(Date));
    });

    it('creates one invoice per currency of the open positions (EUR call unchanged)', async () => {
      const positions = [
        {
          id: 'pos-eur',
          subscriptionId: 'sub-eur',
          userId: 'user-1',
          description: 'Subscription EUR',
          billUntil: new Date('2024-02-01'),
          skipIfNoBillableAmount: true,
          currency: 'EUR',
        },
        {
          id: 'pos-usd',
          subscriptionId: 'sub-usd',
          userId: 'user-1',
          description: 'Subscription USD',
          billUntil: new Date('2024-02-01'),
          skipIfNoBillableAmount: true,
          currency: 'USD',
        },
        {
          id: 'pos-usd-adj',
          subscriptionId: 'sub-usd',
          userId: 'user-1',
          description: 'Configuration change',
          billUntil: new Date('2024-02-01'),
          skipIfNoBillableAmount: true,
          adjustmentNet: '2.5000',
          currency: 'USD',
        },
      ] as any;
      const subscriptionsRepository = {
        findByIdOrThrow: jest
          .fn()
          .mockImplementation((id: string) =>
            Promise.resolve({ ...subscriptionBase, id, currency: id === 'sub-usd' ? 'USD' : 'EUR' }),
          ),
      } as any;
      const plansRepository = { findByIdOrThrow: jest.fn().mockResolvedValue(planBase) } as any;
      const invoiceService = {
        createAndIssue: jest
          .fn()
          .mockResolvedValueOnce({ invoiceRefId: 'ref-eur' })
          .mockResolvedValueOnce({ invoiceRefId: 'ref-usd' }),
      } as any;
      const openPositionsRepository = { markManyBilled: jest.fn(), markPeriodChargeBilled: jest.fn() } as any;
      const service = createService({
        subscriptionsRepository,
        plansRepository,
        invoiceService,
        openPositionsRepository,
      });
      const charge = jest.fn().mockResolvedValue({
        amount: 10,
        chargePeriod: {
          baseAmount: 10,
          units: 1,
          periods: [],
          periodStart: new Date('2024-01-01'),
          periodEnd: new Date('2024-02-01'),
        },
        meterLines: [],
      });

      (service as any).getBillableChargeForGroup = charge;

      const result = await service.createAccumulatedInvoice('user-1', positions);

      expect(result).toEqual({ invoiceRefId: 'ref-eur', invoiceRefIds: ['ref-eur', 'ref-usd'] });
      expect(charge).toHaveBeenCalledWith(expect.objectContaining({ subscriptionId: 'sub-eur' }), 'EUR', 'en');
      expect(charge).toHaveBeenCalledWith(expect.objectContaining({ subscriptionId: 'sub-usd' }), 'USD', 'en');
      expect(invoiceService.createAndIssue).toHaveBeenNthCalledWith(1, {
        subscriptionId: 'sub-eur',
        userId: 'user-1',
        lineInputs: [expect.objectContaining({ description: 'Subscription EUR', unitPriceNet: 10 })],
        promotionApplications: [],
        customerReferences: EMPTY_CUSTOMER_REFERENCES,
        language: 'en',
        servicePeriod: { start: new Date('2024-01-01'), end: new Date('2024-02-01') },
      });
      expect(invoiceService.createAndIssue).toHaveBeenNthCalledWith(2, {
        subscriptionId: 'sub-usd',
        userId: 'user-1',
        currency: 'USD',
        lineInputs: [
          expect.objectContaining({ description: 'Subscription USD', unitPriceNet: 10 }),
          expect.objectContaining({ description: 'Configuration change', unitPriceNet: 2.5 }),
        ],
        promotionApplications: [],
        customerReferences: EMPTY_CUSTOMER_REFERENCES,
        language: 'en',
        servicePeriod: { start: new Date('2024-01-01'), end: new Date('2024-02-01') },
      });
      expect(defaultPromotionApplicationService.calculatePromotions).toHaveBeenCalledWith(
        expect.objectContaining({ subscriptionId: 'sub-usd', currency: 'USD' }),
      );
      expect(defaultPromotionApplicationService.calculatePromotions).toHaveBeenCalledWith(
        expect.not.objectContaining({ currency: expect.anything() }),
      );
      expect(openPositionsRepository.markPeriodChargeBilled).toHaveBeenCalledWith(
        'pos-eur',
        'ref-eur',
        expect.any(Date),
      );
      expect(openPositionsRepository.markPeriodChargeBilled).toHaveBeenCalledWith(
        'pos-usd',
        'ref-usd',
        expect.any(Date),
      );
      expect(openPositionsRepository.markManyBilled).toHaveBeenCalledWith(['pos-usd-adj'], 'ref-usd');
    });

    it('bills positions with different customer references on separate invoices', async () => {
      const positions = [
        // Recurring charges take their subscription's references; one-off positions keep their own.
        { id: 'p1', subscriptionId: 'sub-a', userId: 'user-1', billUntil: new Date('2024-02-01'), currency: 'EUR' },
        { id: 'p2', subscriptionId: 'sub-b', userId: 'user-1', billUntil: new Date('2024-02-01'), currency: 'EUR' },
        {
          id: 'p3',
          subscriptionId: 'sub-b',
          userId: 'user-1',
          billUntil: new Date('2024-02-01'),
          currency: 'EUR',
          adjustmentNet: '5',
          customerOrderReference: 'po-a',
        },
        { id: 'p4', subscriptionId: 'sub-c', userId: 'user-1', billUntil: new Date('2024-02-01'), currency: 'EUR' },
      ] as any;
      const findByIdOrThrow = jest.fn(async (id: string) => ({
        id,
        customerOrderReference: id === 'sub-a' ? 'PO-A' : id === 'sub-b' ? 'PO-B' : null,
      }));
      const service = createService({ subscriptionsRepository: { findByIdOrThrow } });
      const inner = jest.fn().mockImplementation(async (_user, groupPositions) => ({
        invoiceRefId: `ref-${groupPositions.map((p: { id: string }) => p.id).join('-')}`,
      }));

      (service as any).createAccumulatedInvoiceInCurrency = inner;

      await expect(service.createAccumulatedInvoice('user-1', positions)).resolves.toEqual({
        invoiceRefId: 'ref-p1-p3',
        invoiceRefIds: ['ref-p1-p3', 'ref-p2', 'ref-p4'],
      });
      expect(inner).toHaveBeenCalledWith(
        'user-1',
        [positions[0], positions[2]],
        'EUR',
        expect.objectContaining({ customerOrderReference: 'PO-A' }),
      );
      expect(inner).toHaveBeenCalledWith(
        'user-1',
        [positions[1]],
        'EUR',
        expect.objectContaining({ customerOrderReference: 'PO-B' }),
      );
      expect(inner).toHaveBeenCalledWith('user-1', [positions[3]], 'EUR', EMPTY_CUSTOMER_REFERENCES);
      // Each subscription is looked up once.
      expect(findByIdOrThrow).toHaveBeenCalledTimes(3);
    });

    it('still bills the other currencies when one currency fails', async () => {
      const positions = [
        { id: 'p1', subscriptionId: 's1', userId: 'user-1', billUntil: new Date('2024-02-01'), currency: 'USD' },
        { id: 'p2', subscriptionId: 's2', userId: 'user-1', billUntil: new Date('2024-02-01'), currency: 'EUR' },
      ] as any;
      const service = createService({
        invoiceService: { createAndIssue: jest.fn() },
        openPositionsRepository: { markManyBilled: jest.fn() },
      });
      const inner = jest
        .fn()
        .mockRejectedValueOnce(new Error('No price in USD is available'))
        .mockResolvedValueOnce({ invoiceRefId: 'ref-eur' });

      (service as any).createAccumulatedInvoiceInCurrency = inner;

      await expect(service.createAccumulatedInvoice('user-1', positions)).resolves.toEqual({
        invoiceRefId: 'ref-eur',
        invoiceRefIds: ['ref-eur'],
      });
      expect(inner).toHaveBeenCalledWith('user-1', [positions[0]], 'USD', EMPTY_CUSTOMER_REFERENCES);
      expect(inner).toHaveBeenCalledWith('user-1', [positions[1]], 'EUR', EMPTY_CUSTOMER_REFERENCES);

      inner.mockReset().mockRejectedValue(new Error('boom'));
      await expect(service.createAccumulatedInvoice('user-1', positions)).rejects.toThrow('boom');
    });

    it('leaves a position unbilled when its currency differs from its subscription', async () => {
      const service = createService({
        subscriptionsRepository: {
          findByIdOrThrow: jest.fn().mockResolvedValue({ ...subscriptionBase, currency: 'USD' }),
        },
      });

      await expect(
        (service as any).getBillableChargeForGroup(
          { representative: { id: 'p1', subscriptionId: 'sub-1', userId: 'user-1', currency: 'EUR' } },
          'EUR',
        ),
      ).resolves.toBeNull();
    });

    it('returns undefined when no positions', async () => {
      const openPositionsRepository = { markManyBilled: jest.fn() } as any;
      const service = createService({ openPositionsRepository });
      const result = await service.createAccumulatedInvoice('user-1', []);

      expect(result).toBeUndefined();
      expect(openPositionsRepository.markManyBilled).not.toHaveBeenCalled();
    });

    it('returns undefined when total below minimum and all positions skip', async () => {
      const positions = [
        {
          id: 'pos-1',
          subscriptionId: 'sub-1',
          userId: 'user-1',
          description: 'Sub',
          billUntil: new Date(),
          skipIfNoBillableAmount: true,
        },
      ] as any;
      const subscriptionsRepository = { findByIdOrThrow: jest.fn().mockResolvedValue(subscriptionBase) } as any;
      const plansRepository = { findByIdOrThrow: jest.fn().mockResolvedValue(planBase) } as any;
      const pricingService = { calculate: jest.fn().mockReturnValue({ totalPrice: 10 }) } as any;
      const invoiceService = { createAndIssue: jest.fn() } as any;
      const usageRecordsRepository = { findLatestForSubscription: jest.fn().mockResolvedValue(null) } as any;
      const openPositionsRepository = { markManyBilled: jest.fn() } as any;
      const service = createService({
        subscriptionsRepository,
        plansRepository,
        pricingService,
        invoiceService,
        usageRecordsRepository,
        openPositionsRepository,
      });

      (service as any).getBillableChargeForGroup = jest.fn().mockResolvedValue(null);

      const result = await service.createAccumulatedInvoice('user-1', positions);

      expect(result).toBeUndefined();
      expect(invoiceService.createAndIssue).not.toHaveBeenCalled();
      expect(openPositionsRepository.markManyBilled).not.toHaveBeenCalled();
    });

    it('holds open positions when payable gross is below checkout minimum', async () => {
      const previousEnv = process.env.BILLING_MIN_CHECKOUT_PAYMENT_AMOUNT;

      process.env.BILLING_MIN_CHECKOUT_PAYMENT_AMOUNT = '1';

      try {
        const positions = [
          {
            id: 'pos-1',
            subscriptionId: 'sub-1',
            userId: 'user-1',
            description: 'Tiny charge',
            billUntil: new Date('2024-02-01'),
            skipIfNoBillableAmount: true,
          },
        ] as any;
        const subscriptionsRepository = {
          findByIdOrThrow: jest.fn().mockResolvedValue({ ...subscriptionBase, id: 'sub-1' }),
        } as any;
        const plansRepository = { findByIdOrThrow: jest.fn().mockResolvedValue(planBase) } as any;
        const pricingService = { calculate: jest.fn().mockReturnValue({ totalPrice: 0.5 }) } as any;
        const invoiceService = { createAndIssue: jest.fn() } as any;
        const usageRecordsRepository = { findLatestForSubscription: jest.fn().mockResolvedValue(null) } as any;
        const openPositionsRepository = { markManyBilled: jest.fn() } as any;
        const taxCalculationService = {
          computeLines: jest.fn().mockReturnValue({
            subtotalNet: 0.5,
            taxTotal: 0.1,
            totalGross: 0.6,
            lines: [],
            taxBreakdown: [],
          }),
        } as any;
        const service = createService({
          subscriptionsRepository,
          plansRepository,
          pricingService,
          invoiceService,
          usageRecordsRepository,
          openPositionsRepository,
          taxCalculationService,
        });

        (service as any).getBillableChargeForGroup = jest.fn().mockResolvedValue({
          amount: 0.5,
          chargePeriod: {
            baseAmount: 0.5,
            units: 1,
            periods: [],
            periodStart: new Date('2024-01-01'),
            periodEnd: new Date('2024-02-01'),
          },
        });

        const result = await service.createAccumulatedInvoice('user-1', positions);

        expect(result).toBeUndefined();
        expect(taxCalculationService.computeLines).toHaveBeenCalled();
        expect(invoiceService.createAndIssue).not.toHaveBeenCalled();
        expect(openPositionsRepository.markManyBilled).not.toHaveBeenCalled();
      } finally {
        if (previousEnv === undefined) {
          delete process.env.BILLING_MIN_CHECKOUT_PAYMENT_AMOUNT;
        } else {
          process.env.BILLING_MIN_CHECKOUT_PAYMENT_AMOUNT = previousEnv;
        }
      }
    });

    it('issues invoice when payable gross meets checkout minimum', async () => {
      const previousEnv = process.env.BILLING_MIN_CHECKOUT_PAYMENT_AMOUNT;

      process.env.BILLING_MIN_CHECKOUT_PAYMENT_AMOUNT = '1';

      try {
        const positions = [
          {
            id: 'pos-1',
            subscriptionId: 'sub-1',
            userId: 'user-1',
            description: 'Charge',
            billUntil: new Date('2024-02-01'),
            skipIfNoBillableAmount: true,
          },
        ] as any;
        const subscriptionsRepository = {
          findByIdOrThrow: jest.fn().mockResolvedValue({ ...subscriptionBase, id: 'sub-1' }),
        } as any;
        const plansRepository = { findByIdOrThrow: jest.fn().mockResolvedValue(planBase) } as any;
        const pricingService = { calculate: jest.fn().mockReturnValue({ totalPrice: 10 }) } as any;
        const invoiceService = {
          createAndIssue: jest.fn().mockResolvedValue({ invoiceRefId: 'ref-1' }),
        } as any;
        const usageRecordsRepository = { findLatestForSubscription: jest.fn().mockResolvedValue(null) } as any;
        const openPositionsRepository = { markManyBilled: jest.fn(), markPeriodChargeBilled: jest.fn() } as any;
        const taxCalculationService = {
          computeLines: jest.fn().mockReturnValue({
            subtotalNet: 10,
            taxTotal: 1.9,
            totalGross: 11.9,
            lines: [],
            taxBreakdown: [],
          }),
        } as any;
        const service = createService({
          subscriptionsRepository,
          plansRepository,
          pricingService,
          invoiceService,
          usageRecordsRepository,
          openPositionsRepository,
          taxCalculationService,
        });

        (service as any).getBillableChargeForGroup = jest.fn().mockResolvedValue({
          amount: 10,
          chargePeriod: {
            baseAmount: 10,
            units: 1,
            periods: [],
            periodStart: new Date('2024-01-01'),
            periodEnd: new Date('2024-02-01'),
          },
        });

        const result = await service.createAccumulatedInvoice('user-1', positions);

        expect(result).toEqual({ invoiceRefId: 'ref-1' });
        expect(invoiceService.createAndIssue).toHaveBeenCalled();
        expect(openPositionsRepository.markPeriodChargeBilled).toHaveBeenCalledWith('pos-1', 'ref-1', expect.any(Date));
      } finally {
        if (previousEnv === undefined) {
          delete process.env.BILLING_MIN_CHECKOUT_PAYMENT_AMOUNT;
        } else {
          process.env.BILLING_MIN_CHECKOUT_PAYMENT_AMOUNT = previousEnv;
        }
      }
    });

    it('still issues zero-gross promotional invoices below checkout minimum', async () => {
      const previousEnv = process.env.BILLING_MIN_CHECKOUT_PAYMENT_AMOUNT;

      process.env.BILLING_MIN_CHECKOUT_PAYMENT_AMOUNT = '1';

      try {
        const positions = [
          {
            id: 'pos-1',
            subscriptionId: 'sub-1',
            userId: 'user-1',
            description: 'Promotional',
            billUntil: new Date('2024-02-01'),
            skipIfNoBillableAmount: true,
          },
        ] as any;
        const subscriptionsRepository = {
          findByIdOrThrow: jest.fn().mockResolvedValue({ ...subscriptionBase, id: 'sub-1' }),
        } as any;
        const plansRepository = { findByIdOrThrow: jest.fn().mockResolvedValue(planBase) } as any;
        const pricingService = { calculate: jest.fn().mockReturnValue({ totalPrice: 10 }) } as any;
        const invoiceService = {
          createAndIssue: jest.fn().mockResolvedValue({ invoiceRefId: 'ref-promo' }),
        } as any;
        const usageRecordsRepository = { findLatestForSubscription: jest.fn().mockResolvedValue(null) } as any;
        const openPositionsRepository = { markManyBilled: jest.fn(), markPeriodChargeBilled: jest.fn() } as any;
        const taxCalculationService = {
          computeLines: jest.fn().mockReturnValue({
            subtotalNet: 0,
            taxTotal: 0,
            totalGross: 0,
            lines: [],
            taxBreakdown: [],
          }),
        } as any;
        const service = createService({
          subscriptionsRepository,
          plansRepository,
          pricingService,
          invoiceService,
          usageRecordsRepository,
          openPositionsRepository,
          taxCalculationService,
        });

        (service as any).getBillableChargeForGroup = jest.fn().mockResolvedValue({
          amount: 10,
          chargePeriod: {
            baseAmount: 10,
            units: 1,
            periods: [],
            periodStart: new Date('2024-01-01'),
            periodEnd: new Date('2024-02-01'),
          },
        });

        const result = await service.createAccumulatedInvoice('user-1', positions);

        expect(result).toEqual({ invoiceRefId: 'ref-promo' });
        expect(invoiceService.createAndIssue).toHaveBeenCalled();
        expect(openPositionsRepository.markPeriodChargeBilled).toHaveBeenCalledWith(
          'pos-1',
          'ref-promo',
          expect.any(Date),
        );
      } finally {
        if (previousEnv === undefined) {
          delete process.env.BILLING_MIN_CHECKOUT_PAYMENT_AMOUNT;
        } else {
          process.env.BILLING_MIN_CHECKOUT_PAYMENT_AMOUNT = previousEnv;
        }
      }
    });
  });

  describe('getUnbilledTotalForUser', () => {
    it('counts what the invoice will ask for: the time of the charge, less promotions', async () => {
      const calculatePromotions = jest.fn().mockResolvedValue({ adjustedSubtotalNet: 4 });
      const service = createService({
        subscriptionsRepository: { findByIdOrThrow: jest.fn().mockResolvedValue({ id: 'sub-1', planId: 'plan-1' }) },
        plansRepository: { findByIdOrThrow: jest.fn().mockResolvedValue({ id: 'plan-1' }) },
        promotionApplicationService: { calculatePromotions },
      }) as any;
      const periodStart = new Date('2026-12-25');
      const periodEnd = new Date('2027-01-01');
      const periods = [{ start: periodStart, end: periodEnd, periodEnd, units: 7 / 31, startsPeriod: true }];
      const group = { representative: { subscriptionId: 'sub-1' } };

      service.getBillableChargeForGroup = jest
        .fn()
        .mockResolvedValueOnce({ amount: 9, chargePeriod: { baseAmount: 7, periodStart, periodEnd, periods } })
        .mockResolvedValueOnce(null);

      await expect(service.getBillableNetTotalAfterPromotionsForGroup(group, 'user-1')).resolves.toBe(4);
      expect(calculatePromotions).toHaveBeenCalledWith(
        expect.objectContaining({
          chargeLines: [expect.objectContaining({ unitPriceNet: 9 })],
          subscriptionChargeNet: 7,
          chargePeriod: { start: periodStart, end: periodEnd },
          periods,
        }),
      );
      await expect(service.getBillableNetTotalAfterPromotionsForGroup(group, 'user-1')).resolves.toBe(0);
    });

    it('returns 0 when user has no unbilled positions', async () => {
      const openPositionsRepository = {
        findUnbilledByUserId: jest.fn().mockResolvedValue([]),
      } as any;
      const service = createService({ openPositionsRepository });
      const result = await service.getUnbilledTotalForUser('user-1');

      expect(result).toBe(0);
      expect(openPositionsRepository.findUnbilledByUserId).toHaveBeenCalledWith('user-1');
    });

    it('sums unbilled amounts per currency (getUnbilledTotalForUser: the EUR part)', async () => {
      const openPositionsRepository = {
        findUnbilledByUserId: jest.fn().mockResolvedValue([
          { id: 'a', subscriptionId: 's-eur', userId: 'user-1', currency: 'EUR', adjustmentNet: null },
          { id: 'b', subscriptionId: 's-eur', userId: 'user-1', currency: 'EUR', adjustmentNet: '1.2500' },
          { id: 'c', subscriptionId: 's-usd', userId: 'user-1', currency: 'USD', adjustmentNet: null },
        ]),
      } as any;
      const service = createService({ openPositionsRepository });
      const netTotal = jest
        .fn()
        .mockImplementation(async (_group: unknown, _userId: string, currency: string) =>
          currency === 'USD' ? 7.333 : 10,
        );

      (service as any).getBillableNetTotalAfterPromotionsForGroup = netTotal;

      await expect(service.getUnbilledTotalsForUser('user-1')).resolves.toEqual([
        { currency: 'EUR', amount: 11.25 },
        { currency: 'USD', amount: 7.33 },
      ]);
      await expect(service.getUnbilledTotalForUser('user-1')).resolves.toBe(11.25);
    });
    it('leaves subscriptions with an unreadable provider catalog out of the (display) totals', async () => {
      const openPositionsRepository = {
        findUnbilledByUserId: jest.fn().mockResolvedValue([
          { id: 'a', subscriptionId: 's-ok', userId: 'user-1', currency: 'EUR', adjustmentNet: null },
          { id: 'b', subscriptionId: 's-hetzner', userId: 'user-1', currency: 'EUR', adjustmentNet: null },
        ]),
      } as any;
      const service = createService({ openPositionsRepository });

      (service as any).getBillableNetTotalAfterPromotionsForGroup = jest
        .fn()
        .mockImplementation(async (position: { subscriptionId: string }) => {
          if (position.subscriptionId === 's-hetzner') {
            throw new ProviderCatalogUnavailableException(
              'hetzner',
              'HETZNER_API_TOKEN environment variable is not set',
            );
          }

          return 10;
        });

      await expect(service.getUnbilledTotalsForUser('user-1')).resolves.toEqual([{ currency: 'EUR', amount: 10 }]);
    });

    it('still fails on unexpected errors', async () => {
      const openPositionsRepository = {
        findUnbilledByUserId: jest
          .fn()
          .mockResolvedValue([
            { id: 'a', subscriptionId: 's-1', userId: 'user-1', currency: 'EUR', adjustmentNet: null },
          ]),
      } as any;
      const service = createService({ openPositionsRepository });

      (service as any).getBillableNetTotalAfterPromotionsForGroup = jest.fn().mockRejectedValue(new Error('db down'));

      await expect(service.getUnbilledTotalsForUser('user-1')).rejects.toThrow('db down');
    });
  });

  describe('resolveSubscriptionPricing', () => {
    it('passes billingBasePrice override from subscription items to pricing service', async () => {
      subscriptionItemsRepository.findBySubscription.mockResolvedValue([
        {
          configSnapshot: { billingBasePrice: 6.49, serverType: 'cpx11' },
          serviceType: { provider: 'hetzner', providerDefaults: {} },
        },
      ]);
      const plan = {
        id: 'plan-1',
        basePrice: '4.15',
        marginPercent: '0',
        marginFixed: '0',
      };
      const pricingService = { calculate: jest.fn().mockReturnValue({ totalPrice: 6.49 }) } as any;
      const service = createService({
        plansRepository: { findByIdOrThrow: jest.fn().mockResolvedValue(plan) } as any,
        pricingService,
      });

      await (service as any).resolveSubscriptionPricing('sub-1', plan);

      expect(pricingService.calculate).toHaveBeenCalledWith(plan, 6.49);
      expect(providerServerTypesService.getServerTypes).not.toHaveBeenCalled();
    });

    it('falls back to provider catalog price from serverType when snapshot is missing', async () => {
      subscriptionItemsRepository.findBySubscription.mockResolvedValue([
        {
          configSnapshot: { serverType: 'cpx11' },
          serviceType: { provider: 'hetzner', providerDefaults: {} },
        },
      ]);
      providerServerTypesService.getServerTypes.mockResolvedValue([
        { id: 'cx11', priceMonthly: 4.15 },
        { id: 'cpx11', priceMonthly: 6.49 },
      ]);
      const plan = {
        id: 'plan-1',
        allowCustomerServerTypeSelection: true,
        basePrice: '4.15',
        marginPercent: '0',
        marginFixed: '0',
      };
      const pricingService = { calculate: jest.fn().mockReturnValue({ totalPrice: 6.49 }) } as any;
      const service = createService({
        plansRepository: { findByIdOrThrow: jest.fn().mockResolvedValue(plan) } as any,
        pricingService,
      });

      await (service as any).resolveSubscriptionPricing('sub-1', plan);

      expect(pricingService.calculate).toHaveBeenCalledWith(plan, 6.49);
      expect(providerServerTypesService.getServerTypes).toHaveBeenCalledWith('hetzner', {});
    });
  });

  describe('promotion commit ordering', () => {
    it('commits redemption updates with rollback and rolls back when invoice issuance fails', async () => {
      const subscriptionsRepository = {
        findByIdOrThrow: jest.fn().mockResolvedValue({
          id: 'sub-1',
          userId: 'user-1',
          planId: 'plan-1',
          createdAt: new Date('2024-01-01T00:00:00Z'),
        }),
      } as any;
      const plansRepository = {
        findByIdOrThrow: jest.fn().mockResolvedValue({
          id: 'plan-1',
          basePrice: '10',
          marginPercent: '0',
          marginFixed: '0',
          billingIntervalType: 'day',
          billInAdvance: false,
          autoRecalculatePriceDaily: false,
          billingIntervalValue: 1,
        }),
      } as any;
      const pricingService = { calculate: jest.fn().mockReturnValue({ totalPrice: 10 }) } as any;
      const invoiceService = {
        createAndIssue: jest.fn().mockRejectedValue(new Error('issue failed')),
      } as any;
      const usageRecordsRepository = { findLatestForSubscription: jest.fn().mockResolvedValue(null) } as any;
      const openPositionsRepository = { markBilled: jest.fn().mockResolvedValue({}) } as any;
      const promotionApplicationService = {
        calculatePromotions: jest.fn().mockResolvedValue({
          discountLines: [],
          applications: [],
          redemptionUpdates: [{ redemptionId: 'red-1', remainingBillingPeriods: 0 }],
        }),
        commitRedemptionUpdatesWithRollback: jest.fn().mockResolvedValue([
          {
            redemptionId: 'red-1',
            previousRemainingBillingPeriods: 1,
            previousStatus: 'active',
          },
        ]),
        rollbackRedemptionUpdates: jest.fn().mockResolvedValue(undefined),
      } as any;
      const service = createService({
        subscriptionsRepository,
        plansRepository,
        pricingService,
        invoiceService,
        usageRecordsRepository,
        openPositionsRepository,
        promotionApplicationService,
      });

      await expect(service.createInvoice('sub-1', 'user-1', 'Test')).rejects.toThrow('issue failed');

      expect(promotionApplicationService.commitRedemptionUpdatesWithRollback).toHaveBeenCalled();
      expect(promotionApplicationService.rollbackRedemptionUpdates).toHaveBeenCalled();
      expect(invoiceService.createAndIssue).toHaveBeenCalled();
    });

    it('commits redemption balances before issuing invoice', async () => {
      const subscriptionsRepository = {
        findByIdOrThrow: jest.fn().mockResolvedValue({
          id: 'sub-1',
          userId: 'user-1',
          planId: 'plan-1',
          createdAt: new Date('2024-01-01T00:00:00Z'),
        }),
      } as any;
      const plansRepository = {
        findByIdOrThrow: jest.fn().mockResolvedValue({
          id: 'plan-1',
          basePrice: '10',
          marginPercent: '0',
          marginFixed: '0',
          billingIntervalType: 'day',
          billInAdvance: false,
          autoRecalculatePriceDaily: false,
          billingIntervalValue: 1,
        }),
      } as any;
      const pricingService = { calculate: jest.fn().mockReturnValue({ totalPrice: 10 }) } as any;
      const invoiceService = {
        createAndIssue: jest.fn().mockResolvedValue({ invoiceRefId: 'ref-1', invoiceNumber: 'INV-1' }),
      } as any;
      const usageRecordsRepository = { findLatestForSubscription: jest.fn().mockResolvedValue(null) } as any;
      const openPositionsRepository = { markBilled: jest.fn().mockResolvedValue({}) } as any;
      const callOrder: string[] = [];
      const promotionApplicationService = {
        calculatePromotions: jest
          .fn()
          .mockResolvedValue({ discountLines: [], applications: [], redemptionUpdates: [] }),
        commitRedemptionUpdatesWithRollback: jest.fn().mockImplementation(async () => {
          callOrder.push('commit');

          return [];
        }),
        rollbackRedemptionUpdates: jest.fn(),
      } as any;

      invoiceService.createAndIssue.mockImplementation(async () => {
        callOrder.push('issue');

        return { invoiceRefId: 'ref-1', invoiceNumber: 'INV-1' };
      });
      const service = createService({
        subscriptionsRepository,
        plansRepository,
        pricingService,
        invoiceService,
        usageRecordsRepository,
        openPositionsRepository,
        promotionApplicationService,
      });

      await service.createInvoice('sub-1', 'user-1', 'Test');

      expect(callOrder).toEqual(['commit', 'issue']);
    });
  });
});
