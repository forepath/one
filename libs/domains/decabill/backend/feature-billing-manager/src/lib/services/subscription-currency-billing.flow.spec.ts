import { BillingIntervalType, type ServicePlanEntity } from '../entities/service-plan.entity';
import type { SubscriptionEntity } from '../entities/subscription.entity';
import { EMPTY_CUSTOMER_REFERENCES } from '../utils/customer-reference.utils';
import { BILLING_CURRENCY_PRICING_CONFIG_KEY } from '../utils/subscription-currency-pricing.util';

import { BillingScheduleService } from './billing-schedule.service';
import { CurrencyPricingService } from './currency-pricing.service';
import { EurLimitService } from './eur-limit.service';
import { InvoiceCreationService } from './invoice-creation.service';
import { PricingService } from './pricing.service';
import { SubscriptionChargePeriodService } from './subscription-charge-period.service';
import { SubscriptionCurrencyPricingService } from './subscription-currency-pricing.service';
import { SubscriptionPeriodChargeService } from './subscription-period-charge.service';

/**
 * One subscription period end to end (unit level): order (currency pricing snapshot) → period charge (open position)
 * → accumulated invoice. The EUR run must produce exactly the calls the EUR billing produced before multi-currency.
 */
describe('subscription billing per currency (order → open position → accumulated invoice)', () => {
  const plan = {
    id: 'plan-1',
    name: 'Hosting',
    basePrice: '10',
    marginPercent: '0',
    marginFixed: '0',
    billingIntervalType: BillingIntervalType.DAY,
    billingIntervalValue: 1,
    billingDayOfMonth: undefined,
    billInAdvance: false,
    taxCategory: 'standard',
    serviceTypeId: null,
    serviceType: null,
  } as unknown as ServicePlanEntity;
  const periodStart = new Date('2024-01-01T00:00:00Z');
  const periodEnd = new Date('2024-01-02T00:00:00Z');

  function setup(currency: string | undefined) {
    const fx = { findRate: jest.fn().mockResolvedValue({ rate: 1.1, rateDate: '2024-01-01', source: 'ecb' }) };
    const catalogPrices = { findForTargets: jest.fn().mockResolvedValue([]) };
    const pricingService = new PricingService();
    const currencyPricing = new SubscriptionCurrencyPricingService(
      new CurrencyPricingService(catalogPrices as never, fx as never),
      pricingService,
      fx as never,
      { getServerTypes: jest.fn().mockResolvedValue([]) } as never,
    );
    const subscription = {
      id: 'sub-1',
      number: 'S-1',
      userId: 'user-1',
      planId: 'plan-1',
      ...(currency ? { currency } : {}),
      currentPeriodStart: periodStart,
      createdAt: periodStart,
    } as unknown as SubscriptionEntity;
    const items: Array<{ configSnapshot: Record<string, unknown> }> = [];
    const createdPositions: Array<Record<string, unknown>> = [];
    const openPositionsRepository = {
      create: jest.fn().mockImplementation(async (dto: Record<string, unknown>) => {
        const position = { id: `pos-${createdPositions.length + 1}`, adjustmentNet: null, currency: 'EUR', ...dto };

        createdPositions.push(position);

        return position;
      }),
      markManyBilled: jest.fn().mockResolvedValue(undefined),
      markPeriodChargeBilled: jest.fn().mockResolvedValue(undefined),
      findUnbilledPeriodCharges: jest.fn().mockResolvedValue([]),
      findChargedUntil: jest.fn().mockResolvedValue(null),
    };
    const itemsRepository = { findBySubscription: jest.fn().mockImplementation(async () => items) };
    const meterBillingService = {
      hasAnyMeterAttachments: jest.fn().mockResolvedValue(false),
      buildMeterChargeLines: jest.fn().mockResolvedValue([]),
    };
    const chargePeriods = new SubscriptionChargePeriodService(
      { findLatestBySubscription: jest.fn().mockResolvedValue(null) } as never,
      itemsRepository as never,
      openPositionsRepository as never,
    );
    const periodCharge = new SubscriptionPeriodChargeService(
      openPositionsRepository as never,
      {} as never,
      new BillingScheduleService(),
      { publishPeriodCharged: jest.fn() } as never,
      meterBillingService as never,
      chargePeriods,
    );
    const invoiceService = { createAndIssue: jest.fn().mockResolvedValue({ invoiceRefId: 'inv-1' }) };
    const invoiceCreation = new InvoiceCreationService(
      { findByIdOrThrow: jest.fn().mockResolvedValue(subscription) } as never,
      { findByIdOrThrow: jest.fn().mockResolvedValue(plan) } as never,
      pricingService,
      invoiceService as never,
      { findBySubscriptionId: jest.fn().mockResolvedValue([]) } as never,
      openPositionsRepository as never,
      itemsRepository as never,
      { getServerTypes: jest.fn().mockResolvedValue([]) } as never,
      {
        calculatePromotions: jest
          .fn()
          .mockResolvedValue({ discountLines: [], applications: [], redemptionUpdates: [] }),
        commitRedemptionUpdatesWithRollback: jest.fn().mockResolvedValue([]),
        rollbackRedemptionUpdates: jest.fn(),
      } as never,
      chargePeriods,
      {
        computeLines: jest.fn().mockImplementation((lines: Array<{ quantity: number; unitPriceNet: number }>) => {
          const net = Math.round(lines.reduce((sum, line) => sum + line.quantity * line.unitPriceNet, 0) * 100) / 100;

          return { subtotalNet: net, taxTotal: 0, totalGross: net, lines: [], taxBreakdown: [] };
        }),
      } as never,
      { resolveForUser: jest.fn().mockResolvedValue({ treatment: {}, forceChargeNonEuIssuerEuB2b: false }) } as never,
      { findBillableBySubscriptionId: jest.fn().mockResolvedValue([]) } as never,
      meterBillingService as never,
      { raiseForSubscriptionPeriod: jest.fn() } as never,
      currencyPricing,
      new EurLimitService(fx as never),
    );

    return {
      fx,
      currencyPricing,
      subscription,
      items,
      createdPositions,
      openPositionsRepository,
      periodCharge,
      invoiceCreation,
      invoiceService,
    };
  }

  async function runPeriod(currency: string | undefined) {
    const ctx = setup(currency);
    // Order: the item config carries the currency pricing basis (EUR: unchanged config).
    const { configSnapshot } = await ctx.currencyPricing.prepareOrderConfig({
      plan,
      currency,
      configSnapshot: {},
    });

    ctx.items.push({ configSnapshot });
    // Later rate changes do not change the subscribed price.
    ctx.fx.findRate.mockResolvedValue({ rate: 1.5, rateDate: '2024-01-02', source: 'ecb' });

    await ctx.periodCharge.recordOpenPositionForPeriod(ctx.subscription, plan, periodEnd, periodStart, periodEnd);

    const result = await ctx.invoiceCreation.createAccumulatedInvoice('user-1', ctx.createdPositions as never);

    return { ...ctx, configSnapshot, result };
  }

  it('bills a USD subscription in USD at the rate of the order', async () => {
    const { configSnapshot, openPositionsRepository, invoiceService, result } = await runPeriod('USD');

    expect(configSnapshot).toEqual({
      [BILLING_CURRENCY_PRICING_CONFIG_KEY]: { currency: 'USD', source: 'derived', rate: 1.1, rateDate: '2024-01-01' },
    });
    expect(openPositionsRepository.create).toHaveBeenCalledWith(expect.objectContaining({ currency: 'USD' }));
    expect(result).toEqual({ invoiceRefId: 'inv-1' });
    expect(invoiceService.createAndIssue).toHaveBeenCalledWith({
      customerReferences: EMPTY_CUSTOMER_REFERENCES,
      language: 'en',
      subscriptionId: 'sub-1',
      userId: 'user-1',
      currency: 'USD',
      lineInputs: [
        {
          description: 'Subscription S-1',
          quantity: 1,
          unitPriceNet: 11,
          taxCategory: 'standard',
          servicePlanId: 'plan-1',
        },
      ],
      promotionApplications: [],
      servicePeriod: { start: periodStart, end: periodEnd },
    });
  });

  it('bills an EUR subscription exactly as before (no currency fields, no rate lookups)', async () => {
    const { configSnapshot, openPositionsRepository, invoiceService, fx, result } = await runPeriod(undefined);

    expect(configSnapshot).toEqual({});
    expect(openPositionsRepository.create).toHaveBeenCalledWith({
      subscriptionId: 'sub-1',
      userId: 'user-1',
      description: 'Subscription S-1',
      billFrom: periodStart,
      billUntil: periodEnd,
      skipIfNoBillableAmount: true,
    });
    expect(fx.findRate).not.toHaveBeenCalled();
    expect(result).toEqual({ invoiceRefId: 'inv-1' });
    expect(invoiceService.createAndIssue).toHaveBeenCalledWith({
      customerReferences: EMPTY_CUSTOMER_REFERENCES,
      language: 'en',
      subscriptionId: 'sub-1',
      userId: 'user-1',
      lineInputs: [
        {
          description: 'Subscription S-1',
          quantity: 1,
          unitPriceNet: 10,
          taxCategory: 'standard',
          servicePlanId: 'plan-1',
        },
      ],
      promotionApplications: [],
      servicePeriod: { start: periodStart, end: periodEnd },
    });
  });

  it('an explicit EUR currency gives the same output as no currency', async () => {
    const eur = await runPeriod('EUR');
    const none = await runPeriod(undefined);

    expect(eur.invoiceService.createAndIssue.mock.calls).toEqual(none.invoiceService.createAndIssue.mock.calls);
    expect(eur.openPositionsRepository.create.mock.calls).toEqual(none.openPositionsRepository.create.mock.calls);
  });
});
