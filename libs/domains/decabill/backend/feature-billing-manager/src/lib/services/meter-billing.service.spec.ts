import { CurrencyPriceUnavailableException } from '@forepath/decabill/backend/util-contributor-host';

import { MeterBillingService } from './meter-billing.service';

describe('MeterBillingService buildSubscriptionMeterHistory', () => {
  const meterId = '11111111-1111-4111-8111-111111111111';
  const planId = '22222222-2222-4222-8222-222222222222';
  const subscriptionId = '33333333-3333-4333-8333-333333333333';
  const addonId = '44444444-4444-4444-8444-444444444444';
  const meter = {
    id: meterId,
    key: 'api_calls',
    name: 'API Calls',
    unitLabel: 'calls',
    aggregator: 'sum' as const,
    defaultUnitPriceNet: '0.01',
    defaultIncludedUsage: '0',
    isActive: true,
  };
  const servicePlansRepository = { findById: jest.fn() };
  const servicePlanMetersRepository = { findByPlanId: jest.fn() };
  const serviceTypeMetersRepository = { findByServiceTypeId: jest.fn() };
  const addonMetersRepository = { findByAddonIds: jest.fn() };
  const subscriptionAddonsRepository = { findBillableBySubscriptionId: jest.fn() };
  const usageRecordsRepository = { findMeteredForSubscriptionInRange: jest.fn() };
  const service = new MeterBillingService(
    servicePlansRepository as never,
    servicePlanMetersRepository as never,
    serviceTypeMetersRepository as never,
    addonMetersRepository as never,
    subscriptionAddonsRepository as never,
    usageRecordsRepository as never,
  );
  const subscription = {
    id: subscriptionId,
    planId,
    createdAt: new Date('2026-01-01T00:00:00Z'),
  };

  beforeEach(() => {
    jest.resetAllMocks();
    servicePlanMetersRepository.findByPlanId.mockResolvedValue([{ meterId, meter, unitPriceNet: null }]);
    serviceTypeMetersRepository.findByServiceTypeId.mockResolvedValue([]);
    subscriptionAddonsRepository.findBillableBySubscriptionId.mockResolvedValue([]);
    addonMetersRepository.findByAddonIds.mockResolvedValue([]);
  });

  it('returns empty meters when subscription has no attachments', async () => {
    servicePlanMetersRepository.findByPlanId.mockResolvedValue([]);
    usageRecordsRepository.findMeteredForSubscriptionInRange.mockResolvedValue([]);

    const from = new Date('2026-01-01T00:00:00.000Z');
    const to = new Date('2026-01-31T23:59:59.999Z');
    const result = await service.buildSubscriptionMeterHistory({
      subscription: subscription as never,
      from,
      to,
      groupBy: 'day',
    });

    expect(result.subscriptionId).toBe(subscriptionId);
    expect(result.from).toBe('2026-01-01');
    expect(result.to).toBe('2026-01-31');
    expect(result.groupBy).toBe('day');
    expect(result.meters).toEqual([]);
  });

  it('buckets entries by day using periodEnd and sums per bucket', async () => {
    usageRecordsRepository.findMeteredForSubscriptionInRange.mockResolvedValue([
      {
        id: 'entry-1',
        meterId,
        value: '10',
        attachmentType: 'plan',
        addonId: null,
        periodStart: new Date('2026-01-09T00:00:00Z'),
        periodEnd: new Date('2026-01-10T12:00:00Z'),
        createdAt: new Date('2026-01-10T12:00:00Z'),
      },
      {
        id: 'entry-2',
        meterId,
        value: '5',
        attachmentType: 'plan',
        addonId: null,
        periodStart: new Date('2026-01-10T12:00:00Z'),
        periodEnd: new Date('2026-01-11T00:00:00Z'),
        createdAt: new Date('2026-01-11T00:00:00Z'),
      },
      {
        id: 'entry-3',
        meterId,
        value: '7',
        attachmentType: 'plan',
        addonId: null,
        periodStart: new Date('2026-01-10T12:00:00Z'),
        periodEnd: new Date('2026-01-11T00:00:00Z'),
        createdAt: new Date('2026-01-11T01:00:00Z'),
      },
    ]);

    const from = new Date('2026-01-01T00:00:00.000Z');
    const to = new Date('2026-01-31T23:59:59.999Z');
    const result = await service.buildSubscriptionMeterHistory({
      subscription: subscription as never,
      from,
      to,
      groupBy: 'day',
    });

    expect(result.meters).toHaveLength(1);
    expect(result.meters[0]?.series).toHaveLength(31);
    expect(result.meters[0]?.series.find((point) => point.period === '2026-01-10')).toEqual({
      period: '2026-01-10',
      value: 10,
    });
    expect(result.meters[0]?.series.find((point) => point.period === '2026-01-11')).toEqual({
      period: '2026-01-11',
      value: 12,
    });
    expect(result.meters[0]?.series.find((point) => point.period === '2026-01-01')).toEqual({
      period: '2026-01-01',
      value: 0,
    });
    expect(result.meters[0]?.totalValue).toBe(22);
  });

  it('buckets entries by month using periodEnd', async () => {
    usageRecordsRepository.findMeteredForSubscriptionInRange.mockResolvedValue([
      {
        id: 'entry-jan',
        meterId,
        value: '4',
        attachmentType: 'plan',
        addonId: null,
        periodStart: new Date('2026-01-20T00:00:00Z'),
        periodEnd: new Date('2026-01-25T00:00:00Z'),
        createdAt: new Date('2026-01-25T00:00:00Z'),
      },
      {
        id: 'entry-feb',
        meterId,
        value: '6',
        attachmentType: 'plan',
        addonId: null,
        periodStart: new Date('2026-02-01T00:00:00Z'),
        periodEnd: new Date('2026-02-05T00:00:00Z'),
        createdAt: new Date('2026-02-05T00:00:00Z'),
      },
    ]);

    const from = new Date('2026-01-01T00:00:00.000Z');
    const to = new Date('2026-02-28T23:59:59.999Z');
    const result = await service.buildSubscriptionMeterHistory({
      subscription: subscription as never,
      from,
      to,
      groupBy: 'month',
    });

    expect(result.meters[0]?.series).toEqual([
      { period: '2026-01-01', value: 4 },
      { period: '2026-02-01', value: 6 },
    ]);
    expect(result.meters[0]?.totalValue).toBe(10);
  });

  it('assigns boundary periodEnd to the correct day bucket', async () => {
    usageRecordsRepository.findMeteredForSubscriptionInRange.mockResolvedValue([
      {
        id: 'boundary',
        meterId,
        value: '3',
        attachmentType: 'plan',
        addonId: null,
        periodStart: new Date('2026-01-14T00:00:00Z'),
        periodEnd: new Date('2026-01-15T23:59:59.999Z'),
        createdAt: new Date('2026-01-15T23:59:59.999Z'),
      },
    ]);

    const from = new Date('2026-01-15T00:00:00.000Z');
    const to = new Date('2026-01-15T23:59:59.999Z');
    const result = await service.buildSubscriptionMeterHistory({
      subscription: subscription as never,
      from,
      to,
      groupBy: 'day',
    });

    expect(result.meters[0]?.series).toEqual([{ period: '2026-01-15', value: 3 }]);
  });

  it('scopes addon attachments separately from plan attachments', async () => {
    servicePlanMetersRepository.findByPlanId.mockResolvedValue([]);
    subscriptionAddonsRepository.findBillableBySubscriptionId.mockResolvedValue([
      { addonId, addonNameSnapshot: 'Extra Storage' },
    ]);
    addonMetersRepository.findByAddonIds.mockResolvedValue([{ addonId, meterId, meter, unitPriceNet: null }]);
    usageRecordsRepository.findMeteredForSubscriptionInRange.mockResolvedValue([
      {
        id: 'plan-entry',
        meterId,
        value: '100',
        attachmentType: 'plan',
        addonId: null,
        periodStart: new Date('2026-01-01T00:00:00Z'),
        periodEnd: new Date('2026-01-02T00:00:00Z'),
        createdAt: new Date('2026-01-02T00:00:00Z'),
      },
      {
        id: 'addon-entry',
        meterId,
        value: '8',
        attachmentType: 'addon',
        addonId,
        periodStart: new Date('2026-01-01T00:00:00Z'),
        periodEnd: new Date('2026-01-02T00:00:00Z'),
        createdAt: new Date('2026-01-02T00:00:00Z'),
      },
    ]);

    const from = new Date('2026-01-01T00:00:00.000Z');
    const to = new Date('2026-01-31T23:59:59.999Z');
    const result = await service.buildSubscriptionMeterHistory({
      subscription: subscription as never,
      from,
      to,
      groupBy: 'day',
    });

    expect(result.meters).toHaveLength(1);
    expect(result.meters[0]?.attachmentType).toBe('addon');
    expect(result.meters[0]?.addonId).toBe(addonId);
    expect(result.meters[0]?.totalValue).toBe(8);
  });
});

describe('MeterBillingService charges and summaries', () => {
  const meterId = '11111111-1111-4111-8111-111111111111';
  const planId = '22222222-2222-4222-8222-222222222222';
  const subscriptionId = '33333333-3333-4333-8333-333333333333';
  const meter = {
    id: meterId,
    key: 'api_calls',
    name: 'API Calls',
    unitLabel: 'calls',
    aggregator: 'sum' as const,
    defaultUnitPriceNet: '1',
    defaultIncludedUsage: '100',
    isActive: true,
  };
  const servicePlansRepository = { findById: jest.fn() };
  const servicePlanMetersRepository = { findByPlanId: jest.fn() };
  const serviceTypeMetersRepository = { findByServiceTypeId: jest.fn() };
  const addonMetersRepository = { findByAddonIds: jest.fn() };
  const subscriptionAddonsRepository = { findBillableBySubscriptionId: jest.fn() };
  const usageRecordsRepository = {
    findMeteredForSubscription: jest.fn(),
    findMeteredForSubscriptionInRange: jest.fn(),
  };
  const service = new MeterBillingService(
    servicePlansRepository as never,
    servicePlanMetersRepository as never,
    serviceTypeMetersRepository as never,
    addonMetersRepository as never,
    subscriptionAddonsRepository as never,
    usageRecordsRepository as never,
  );
  const subscription = {
    id: subscriptionId,
    planId,
    createdAt: new Date('2026-01-01T00:00:00Z'),
    currentPeriodStart: new Date('2026-01-01T00:00:00Z'),
    currentPeriodEnd: new Date('2026-01-31T00:00:00Z'),
  };
  const plan = {
    id: planId,
    serviceTypeId: null,
    billInAdvance: false,
  };
  const periodStart = new Date('2026-01-01T00:00:00Z');
  const periodEnd = new Date('2026-01-31T00:00:00Z');

  beforeEach(() => {
    jest.resetAllMocks();
    servicePlanMetersRepository.findByPlanId.mockResolvedValue([
      { meterId, meter, unitPriceNet: null, includedUsage: null },
    ]);
    serviceTypeMetersRepository.findByServiceTypeId.mockResolvedValue([]);
    subscriptionAddonsRepository.findBillableBySubscriptionId.mockResolvedValue([]);
    addonMetersRepository.findByAddonIds.mockResolvedValue([]);
  });

  it('buildMeterChargeLines subtracts included usage before pricing', async () => {
    usageRecordsRepository.findMeteredForSubscription.mockResolvedValue([
      {
        id: 'entry-1',
        meterId,
        value: '150',
        attachmentType: 'plan',
        addonId: null,
        periodStart,
        periodEnd: new Date('2026-01-15T00:00:00Z'),
        createdAt: new Date('2026-01-15T00:00:00Z'),
      },
    ]);

    const lines = await service.buildMeterChargeLines({
      subscription: subscription as never,
      plan: plan as never,
      periodStart,
      periodEnd,
    });

    expect(lines).toHaveLength(1);
    expect(lines[0]).toEqual(
      expect.objectContaining({
        aggregatedValue: 150,
        billableValue: 50,
        effectiveIncludedUsage: 100,
        effectiveUnitPriceNet: 1,
        unitPriceNet: 50,
      }),
    );
  });

  it('buildMeterChargeLines grants the included usage in every period of a longer charge', async () => {
    const end = (date: string) => new Date(`${date}T00:00:00Z`);

    usageRecordsRepository.findMeteredForSubscription.mockResolvedValue(
      [
        { id: 'e1', value: '150', periodEnd: end('2026-01-15') },
        { id: 'e2', value: '120', periodEnd: end('2026-02-15') },
      ].map((entry) => ({
        ...entry,
        meterId,
        attachmentType: 'plan',
        addonId: null,
        periodStart: entry.periodEnd,
        createdAt: entry.periodEnd,
      })),
    );

    const lines = await service.buildMeterChargeLines({
      subscription: subscription as never,
      plan: plan as never,
      periodStart: end('2026-01-01'),
      periodEnd: end('2026-03-01'),
      periods: [
        { start: end('2026-01-01'), end: end('2026-02-01') },
        { start: end('2026-02-01'), end: end('2026-03-01') },
      ],
    } as never);

    // 50 + 20, not 270 - 100.
    expect(lines.map((line) => line.billableValue)).toEqual([70]);
  });

  it('buildMeterChargeLines omits lines when usage is fully included', async () => {
    usageRecordsRepository.findMeteredForSubscription.mockResolvedValue([
      {
        id: 'entry-1',
        meterId,
        value: '40',
        attachmentType: 'plan',
        addonId: null,
        periodStart,
        periodEnd: new Date('2026-01-15T00:00:00Z'),
        createdAt: new Date('2026-01-15T00:00:00Z'),
      },
    ]);

    const lines = await service.buildMeterChargeLines({
      subscription: subscription as never,
      plan: plan as never,
      periodStart,
      periodEnd,
    });

    expect(lines).toEqual([]);
  });

  it('buildMeterChargeLines bills full usage when included usage is zero', async () => {
    const zeroIncludedMeter = { ...meter, defaultIncludedUsage: '0' };

    servicePlanMetersRepository.findByPlanId.mockResolvedValue([
      { meterId, meter: zeroIncludedMeter, unitPriceNet: null, includedUsage: null },
    ]);
    usageRecordsRepository.findMeteredForSubscription.mockResolvedValue([
      {
        id: 'entry-1',
        meterId,
        value: '75',
        attachmentType: 'plan',
        addonId: null,
        periodStart,
        periodEnd: new Date('2026-01-15T00:00:00Z'),
        createdAt: new Date('2026-01-15T00:00:00Z'),
      },
    ]);

    const lines = await service.buildMeterChargeLines({
      subscription: subscription as never,
      plan: plan as never,
      periodStart,
      periodEnd,
    });

    expect(lines[0]).toEqual(
      expect.objectContaining({
        aggregatedValue: 75,
        billableValue: 75,
        effectiveIncludedUsage: 0,
        unitPriceNet: 75,
      }),
    );
  });

  it('buildMeterChargeLines uses attachment includedUsage override', async () => {
    servicePlanMetersRepository.findByPlanId.mockResolvedValue([
      { meterId, meter, unitPriceNet: null, includedUsage: '20' },
    ]);
    usageRecordsRepository.findMeteredForSubscription.mockResolvedValue([
      {
        id: 'entry-1',
        meterId,
        value: '50',
        attachmentType: 'plan',
        addonId: null,
        periodStart,
        periodEnd: new Date('2026-01-15T00:00:00Z'),
        createdAt: new Date('2026-01-15T00:00:00Z'),
      },
    ]);

    const lines = await service.buildMeterChargeLines({
      subscription: subscription as never,
      plan: plan as never,
      periodStart,
      periodEnd,
    });

    expect(lines[0]).toEqual(
      expect.objectContaining({
        aggregatedValue: 50,
        billableValue: 30,
        effectiveIncludedUsage: 20,
        unitPriceNet: 30,
      }),
    );
  });

  it('buildSubscriptionMeterSummaries expose billableValue and estimatedChargeNet', async () => {
    usageRecordsRepository.findMeteredForSubscription.mockResolvedValue([
      {
        id: 'entry-1',
        meterId,
        value: '120',
        attachmentType: 'plan',
        addonId: null,
        periodStart,
        periodEnd: new Date('2026-01-15T00:00:00Z'),
        createdAt: new Date('2026-01-15T00:00:00Z'),
      },
    ]);

    const summaries = await service.buildSubscriptionMeterSummaries({
      subscription: subscription as never,
    });

    expect(summaries[0]).toEqual(
      expect.objectContaining({
        aggregatedValue: 120,
        billableValue: 20,
        effectiveIncludedUsage: 100,
        estimatedChargeNet: 20,
      }),
    );
  });
});

describe('MeterBillingService charges in the subscription currency', () => {
  const meter = {
    id: 'meter-1',
    key: 'api_calls',
    name: 'API Calls',
    unitLabel: 'calls',
    aggregator: 'sum' as const,
    defaultUnitPriceNet: '0.0125',
    defaultIncludedUsage: '0',
    isActive: true,
  };
  const servicePlanMetersRepository = { findByPlanId: jest.fn() };
  const serviceTypeMetersRepository = { findByServiceTypeId: jest.fn() };
  const addonMetersRepository = { findByAddonIds: jest.fn() };
  const subscriptionAddonsRepository = { findBillableBySubscriptionId: jest.fn() };
  const usageRecordsRepository = { findMeteredForSubscription: jest.fn() };
  const currencyPricing = { price: jest.fn() };
  const service = new MeterBillingService(
    { findById: jest.fn() } as never,
    servicePlanMetersRepository as never,
    serviceTypeMetersRepository as never,
    addonMetersRepository as never,
    subscriptionAddonsRepository as never,
    usageRecordsRepository as never,
    currencyPricing as never,
  );
  const periodStart = new Date('2026-01-01T00:00:00Z');
  const periodEnd = new Date('2026-01-31T00:00:00Z');
  const plan = { id: 'plan-1', serviceTypeId: 'type-1', billInAdvance: false };

  function usage(value: string, addonId: string | null = null) {
    return {
      id: `entry-${value}`,
      meterId: meter.id,
      value,
      attachmentType: addonId ? 'addon' : 'plan',
      addonId,
      periodStart,
      periodEnd: new Date('2026-01-15T00:00:00Z'),
      createdAt: new Date('2026-01-15T00:00:00Z'),
    };
  }

  beforeEach(() => {
    jest.resetAllMocks();
    servicePlanMetersRepository.findByPlanId.mockResolvedValue([]);
    serviceTypeMetersRepository.findByServiceTypeId.mockResolvedValue([]);
    subscriptionAddonsRepository.findBillableBySubscriptionId.mockResolvedValue([]);
    addonMetersRepository.findByAddonIds.mockResolvedValue([]);
    currencyPricing.price.mockImplementation(async (_type: string, _id: string, eur: number, currency: string) => ({
      amount: eur * 2,
      currency,
      source: 'derived',
    }));
  });

  it('EUR subscriptions keep the EUR unit prices without a price lookup', async () => {
    servicePlanMetersRepository.findByPlanId.mockResolvedValue([
      { id: 'link-1', meterId: meter.id, meter, unitPriceNet: null, includedUsage: null },
    ]);
    usageRecordsRepository.findMeteredForSubscription.mockResolvedValue([usage('1000')]);

    const lines = await service.buildMeterChargeLines({
      subscription: { id: 'sub-1', planId: 'plan-1', currency: 'EUR' } as never,
      plan: plan as never,
      periodStart,
      periodEnd,
    });

    expect(lines[0]).toMatchObject({ effectiveUnitPriceNet: 0.0125, unitPriceNet: 12.5 });
    expect(currencyPricing.price).not.toHaveBeenCalled();
  });

  it('prices the meter default via the meter and an override via its override row', async () => {
    servicePlanMetersRepository.findByPlanId.mockResolvedValue([
      { id: 'plan-link', meterId: meter.id, meter, unitPriceNet: null, includedUsage: null },
    ]);
    serviceTypeMetersRepository.findByServiceTypeId.mockResolvedValue([
      {
        id: 'type-link',
        meterId: 'meter-2',
        meter: { ...meter, id: 'meter-2', name: 'Storage' },
        unitPriceNet: '0.02',
        includedUsage: null,
      },
    ]);
    usageRecordsRepository.findMeteredForSubscription.mockResolvedValue([
      usage('1000'),
      { ...usage('500'), id: 'storage', meterId: 'meter-2' },
    ]);

    const lines = await service.buildMeterChargeLines({
      subscription: { id: 'sub-1', planId: 'plan-1', currency: 'USD' } as never,
      plan: plan as never,
      periodStart,
      periodEnd,
    });

    expect(currencyPricing.price).toHaveBeenCalledWith('meter', 'meter-1', 0.0125, 'USD');
    expect(currencyPricing.price).toHaveBeenCalledWith('service_type_meter', 'type-link', 0.02, 'USD');
    // Rate 2 in the mock: 1000 × 0.025 = 25; 500 × 0.04 = 20.
    expect(lines.map((line) => [line.effectiveUnitPriceNet, line.unitPriceNet])).toEqual([
      [0.025, 25],
      [0.04, 20],
    ]);
  });

  it('prices addon meter overrides via the addon meter row and rounds JPY to whole yen', async () => {
    subscriptionAddonsRepository.findBillableBySubscriptionId.mockResolvedValue([
      { addonId: 'addon-1', addonNameSnapshot: 'Backup' },
    ]);
    addonMetersRepository.findByAddonIds.mockResolvedValue([
      { id: 'addon-link', addonId: 'addon-1', meterId: meter.id, meter, unitPriceNet: '0.5', includedUsage: null },
    ]);
    usageRecordsRepository.findMeteredForSubscription.mockResolvedValue([usage('3', 'addon-1')]);
    currencyPricing.price.mockResolvedValue({ amount: 80.33, currency: 'JPY', source: 'derived' });

    const lines = await service.buildMeterChargeLines({
      subscription: { id: 'sub-1', planId: 'plan-1', currency: 'JPY' } as never,
      plan: plan as never,
      periodStart,
      periodEnd,
    });

    expect(currencyPricing.price).toHaveBeenCalledWith('addon_meter', 'addon-link', 0.5, 'JPY');
    // 3 × 80.33 = 240.99 → 241 JPY.
    expect(lines[0]).toMatchObject({ unitPriceNet: 241, attachmentType: 'addon' });
  });

  it('summaries show unit prices and estimates in the subscription currency', async () => {
    servicePlanMetersRepository.findByPlanId.mockResolvedValue([
      { id: 'plan-link', meterId: meter.id, meter, unitPriceNet: null, includedUsage: null },
    ]);
    usageRecordsRepository.findMeteredForSubscription.mockResolvedValue([usage('1000')]);

    const [summary] = await service.buildSubscriptionMeterSummaries({
      subscription: { id: 'sub-1', planId: 'plan-1', currency: 'USD', currentPeriodStart: periodStart } as never,
      periodStart,
      periodEnd,
    });

    expect(summary).toMatchObject({ currency: 'USD', effectiveUnitPriceNet: 0.025, estimatedChargeNet: 25 });
    expect(summary).not.toHaveProperty('priceUnavailable');
  });

  it('summaries flag meters without a price in the subscription currency instead of failing', async () => {
    servicePlanMetersRepository.findByPlanId.mockResolvedValue([
      { id: 'plan-link', meterId: meter.id, meter, unitPriceNet: null, includedUsage: null },
    ]);
    usageRecordsRepository.findMeteredForSubscription.mockResolvedValue([usage('1000')]);
    currencyPricing.price.mockRejectedValue(new CurrencyPriceUnavailableException('USD', '2026-01-31'));

    const [summary] = await service.buildSubscriptionMeterSummaries({
      subscription: { id: 'sub-1', planId: 'plan-1', currency: 'USD' } as never,
      periodStart,
      periodEnd,
    });

    expect(summary).toMatchObject({ currency: 'USD', priceUnavailable: true, estimatedChargeNet: 0 });
  });

  it('EUR summaries keep the EUR prices without a price lookup', async () => {
    servicePlanMetersRepository.findByPlanId.mockResolvedValue([
      { id: 'plan-link', meterId: meter.id, meter, unitPriceNet: null, includedUsage: null },
    ]);
    usageRecordsRepository.findMeteredForSubscription.mockResolvedValue([usage('1000')]);

    const [summary] = await service.buildSubscriptionMeterSummaries({
      subscription: { id: 'sub-1', planId: 'plan-1' } as never,
      periodStart,
      periodEnd,
    });

    expect(summary).toMatchObject({ currency: 'EUR', effectiveUnitPriceNet: 0.0125, estimatedChargeNet: 12.5 });
    expect(currencyPricing.price).not.toHaveBeenCalled();
  });
});
