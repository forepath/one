import { BadRequestException } from '@nestjs/common';

import { UsageService } from './usage.service';

describe('UsageService', () => {
  const usageRecordsRepository = {
    findLatestForSubscription: jest.fn(),
    create: jest.fn(),
    findMeteredForSubscription: jest.fn(),
    findMeteredForSubscriptionPage: jest.fn(),
    findByIdForSubscriptionOrThrow: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
  };
  const subscriptionsRepository = {
    findByIdOrThrow: jest.fn(),
  };
  const servicePlansRepository = {
    findByIdOrThrow: jest.fn(),
  };
  const servicePlanMetersRepository = {
    findByPlanAndMeter: jest.fn(),
  };
  const serviceTypeMetersRepository = {
    findByServiceTypeAndMeter: jest.fn(),
  };
  const addonMetersRepository = {
    findByAddonAndMeter: jest.fn(),
  };
  const subscriptionAddonsRepository = {
    findBillableBySubscriptionId: jest.fn().mockResolvedValue([]),
  };
  const meterBillingService = {
    hasAnyMeterAttachments: jest.fn().mockResolvedValue(false),
  };
  const billingNotificationPublisher = {
    publish: jest.fn(),
  };
  const billingMeterRealtime = {
    emitMeterSummaryUpdate: jest.fn().mockResolvedValue(undefined),
  };
  const service = new UsageService(
    usageRecordsRepository as never,
    subscriptionsRepository as never,
    servicePlansRepository as never,
    servicePlanMetersRepository as never,
    serviceTypeMetersRepository as never,
    addonMetersRepository as never,
    subscriptionAddonsRepository as never,
    meterBillingService as never,
    billingNotificationPublisher as never,
    billingMeterRealtime as never,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    meterBillingService.hasAnyMeterAttachments.mockResolvedValue(false);
  });

  it('rejects usage records for advance-billed subscriptions', async () => {
    subscriptionsRepository.findByIdOrThrow.mockResolvedValue({ id: 'sub-1', planId: 'plan-1' });
    servicePlansRepository.findByIdOrThrow.mockResolvedValue({ id: 'plan-1', billInAdvance: true });

    await expect(
      service.createUsage({
        subscriptionId: 'sub-1',
        periodStart: new Date(),
        periodEnd: new Date(),
        usageSource: 'admin',
        usagePayload: { totalCost: 1 },
      }),
    ).rejects.toThrow(BadRequestException);

    expect(usageRecordsRepository.create).not.toHaveBeenCalled();
  });

  it('creates legacy usage records for arrear-billed subscriptions without meters', async () => {
    subscriptionsRepository.findByIdOrThrow.mockResolvedValue({ id: 'sub-1', planId: 'plan-1' });
    servicePlansRepository.findByIdOrThrow.mockResolvedValue({ id: 'plan-1', billInAdvance: false });
    usageRecordsRepository.create.mockResolvedValue({
      id: 'usage-1',
      subscriptionId: 'sub-1',
      meterId: null,
      attachmentType: null,
      addonId: null,
      value: null,
    });

    const dto = {
      subscriptionId: 'sub-1',
      periodStart: new Date('2026-01-01'),
      periodEnd: new Date('2026-02-01'),
      usageSource: 'admin',
      usagePayload: { totalCost: 1 },
    };

    await expect(service.createUsage(dto)).resolves.toEqual(expect.objectContaining({ id: 'usage-1' }));
    expect(usageRecordsRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        subscriptionId: 'sub-1',
        usagePayload: { totalCost: 1 },
        meterId: null,
      }),
    );
    expect(billingNotificationPublisher.publish).toHaveBeenCalledWith(
      'usage.recorded',
      expect.objectContaining({ usageRecordId: 'usage-1' }),
    );
    expect(billingMeterRealtime.emitMeterSummaryUpdate).toHaveBeenCalledWith('sub-1');
  });

  it('requires meterId and value when subscription has meter attachments', async () => {
    subscriptionsRepository.findByIdOrThrow.mockResolvedValue({ id: 'sub-1', planId: 'plan-1' });
    servicePlansRepository.findByIdOrThrow.mockResolvedValue({ id: 'plan-1', billInAdvance: false });
    meterBillingService.hasAnyMeterAttachments.mockResolvedValue(true);

    await expect(
      service.createUsage({
        subscriptionId: 'sub-1',
        periodStart: new Date(),
        periodEnd: new Date(),
        usageSource: 'admin',
        usagePayload: {},
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('creates plan-scoped metered usage when meter is attached to plan', async () => {
    subscriptionsRepository.findByIdOrThrow.mockResolvedValue({ id: 'sub-1', planId: 'plan-1' });
    servicePlansRepository.findByIdOrThrow.mockResolvedValue({ id: 'plan-1', billInAdvance: false });
    meterBillingService.hasAnyMeterAttachments.mockResolvedValue(true);
    servicePlanMetersRepository.findByPlanAndMeter.mockResolvedValue({ id: 'link-1' });
    usageRecordsRepository.create.mockResolvedValue({
      id: 'usage-2',
      subscriptionId: 'sub-1',
      meterId: 'meter-1',
      attachmentType: 'plan',
      addonId: null,
      value: '12.5',
    });

    await expect(
      service.createUsage({
        subscriptionId: 'sub-1',
        periodStart: new Date('2026-01-01'),
        periodEnd: new Date('2026-02-01'),
        usageSource: 'admin',
        meterId: 'meter-1',
        value: 12.5,
        attachmentType: 'plan',
      }),
    ).resolves.toEqual(expect.objectContaining({ id: 'usage-2' }));

    expect(usageRecordsRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        meterId: 'meter-1',
        value: '12.5',
        attachmentType: 'plan',
        addonId: null,
      }),
    );
  });

  it('rejects negative meter values on create', async () => {
    subscriptionsRepository.findByIdOrThrow.mockResolvedValue({ id: 'sub-1', planId: 'plan-1' });
    servicePlansRepository.findByIdOrThrow.mockResolvedValue({ id: 'plan-1', billInAdvance: false });
    meterBillingService.hasAnyMeterAttachments.mockResolvedValue(true);
    servicePlanMetersRepository.findByPlanAndMeter.mockResolvedValue({ id: 'link-1' });

    await expect(
      service.createUsage({
        subscriptionId: 'sub-1',
        periodStart: new Date('2026-01-01'),
        periodEnd: new Date('2026-02-01'),
        usageSource: 'admin',
        meterId: 'meter-1',
        value: -1,
        attachmentType: 'plan',
      }),
    ).rejects.toThrow(BadRequestException);

    expect(usageRecordsRepository.create).not.toHaveBeenCalled();
  });

  it('lists one page of meter entries with the total', async () => {
    usageRecordsRepository.findMeteredForSubscriptionPage.mockResolvedValue({
      items: [
        {
          id: 'usage-1',
          subscriptionId: 'sub-1',
          meterId: 'meter-1',
          value: 3,
          attachmentType: 'plan',
          addonId: null,
          periodStart: new Date('2026-01-01'),
          periodEnd: new Date('2026-01-31'),
          usageSource: 'admin',
          usagePayload: {},
          createdAt: new Date('2026-01-02'),
        },
      ],
      total: 26,
    });

    const result = await service.listMeterEntries('sub-1', 25, 25);

    expect(usageRecordsRepository.findMeteredForSubscriptionPage).toHaveBeenCalledWith('sub-1', 25, 25);
    expect(result.total).toBe(26);
    expect(result.limit).toBe(25);
    expect(result.offset).toBe(25);
    expect(result.items).toHaveLength(1);
    expect(result.items[0]).toEqual(expect.objectContaining({ id: 'usage-1', meterId: 'meter-1', value: 3 }));
  });

  describe('meter entries', () => {
    const start = new Date('2027-01-01');
    const end = new Date('2027-01-02');
    const existing = {
      id: 'entry-1',
      subscriptionId: 'sub-1',
      meterId: 'meter-1',
      attachmentType: 'plan',
      addonId: null,
      value: '5',
      periodStart: start,
      periodEnd: end,
      usagePayload: { note: 'old' },
    };
    const entry = { subscriptionId: 'sub-1', periodStart: start, periodEnd: end, usageSource: 'admin' };

    beforeEach(() => {
      subscriptionsRepository.findByIdOrThrow.mockResolvedValue({ id: 'sub-1', planId: 'plan-1' });
      servicePlansRepository.findByIdOrThrow.mockResolvedValue({ billInAdvance: false, serviceTypeId: 'type-1' });
      servicePlanMetersRepository.findByPlanAndMeter.mockResolvedValue(null);
      serviceTypeMetersRepository.findByServiceTypeAndMeter.mockResolvedValue(null);
      addonMetersRepository.findByAddonAndMeter.mockResolvedValue(null);
      subscriptionAddonsRepository.findBillableBySubscriptionId.mockResolvedValue([{ addonId: 'addon-1' }]);
      usageRecordsRepository.findByIdForSubscriptionOrThrow.mockResolvedValue({ ...existing });
      usageRecordsRepository.create.mockImplementation(async (row: object) => ({ id: 'new', ...row }));
      usageRecordsRepository.update.mockImplementation(async (row: object, patch: object) => ({ ...row, ...patch }));
    });

    it('records usage of a meter of the service type', async () => {
      serviceTypeMetersRepository.findByServiceTypeAndMeter.mockResolvedValue({ id: 'link' });
      await expect(service.createMeterEntry({ ...entry, meterId: 'meter-1', value: 7 })).resolves.toMatchObject({
        id: 'new',
        value: 7,
        attachmentType: 'plan',
        addonId: null,
      });
    });

    it.each([
      [{}, 'meterId is required'],
      [{ meterId: 'meter-1' }, 'finite number'],
      [{ meterId: 'meter-1', value: -1 }, 'greater than or equal to 0'],
      [{ meterId: 'meter-1', value: 1 }, 'not attached to the subscription plan'],
      [{ meterId: 'meter-1', value: 1, attachmentType: 'addon' as const }, 'addonId is required'],
      [{ meterId: 'meter-1', value: 1, attachmentType: 'addon' as const, addonId: 'x' }, 'not an active billable'],
      [{ meterId: 'meter-1', value: 1, attachmentType: 'addon' as const, addonId: 'addon-1' }, 'specified addon'],
    ])('refuses usage that could not be billed: %j', async (usage, message) => {
      await expect(service.createMeterEntry({ ...entry, ...usage })).rejects.toThrow(message);
      expect(usageRecordsRepository.create).not.toHaveBeenCalled();
    });

    it('changes only what was sent', async () => {
      servicePlanMetersRepository.findByPlanAndMeter.mockResolvedValue({ id: 'link' });
      await expect(service.updateMeterEntry('sub-1', 'entry-1', { value: 0 })).resolves.toMatchObject({
        value: 0,
        periodStart: start,
        periodEnd: end,
        usagePayload: { note: 'old' },
      });
      expect(billingNotificationPublisher.publish).toHaveBeenCalledWith(
        'usage.updated',
        expect.objectContaining({ usageRecordId: 'entry-1', value: '0' }),
      );
    });

    it('moves an entry to an add-on and back', async () => {
      addonMetersRepository.findByAddonAndMeter.mockResolvedValue({ id: 'link' });
      servicePlanMetersRepository.findByPlanAndMeter.mockResolvedValue({ id: 'link' });
      await expect(
        service.updateMeterEntry('sub-1', 'entry-1', { attachmentType: 'addon', addonId: 'addon-1' }),
      ).resolves.toMatchObject({ attachmentType: 'addon', addonId: 'addon-1' });
      usageRecordsRepository.findByIdForSubscriptionOrThrow.mockResolvedValue({
        ...existing,
        attachmentType: 'addon',
        addonId: 'addon-1',
      });
      await expect(service.updateMeterEntry('sub-1', 'entry-1', { attachmentType: 'plan' })).resolves.toMatchObject({
        attachmentType: 'plan',
        addonId: null,
      });
    });

    it('refuses changes for prepaid plans and of entries without a meter', async () => {
      usageRecordsRepository.findByIdForSubscriptionOrThrow.mockResolvedValue({ ...existing, meterId: null });
      await expect(service.updateMeterEntry('sub-1', 'entry-1', { value: 1 })).rejects.toThrow('Only metered');
      servicePlansRepository.findByIdOrThrow.mockResolvedValue({ billInAdvance: true });
      await expect(service.updateMeterEntry('sub-1', 'entry-1', { value: 1 })).rejects.toThrow('advance-billed');
      expect(usageRecordsRepository.update).not.toHaveBeenCalled();
    });

    it('deletes an entry of the subscription', async () => {
      await service.deleteMeterEntry('sub-1', 'entry-1');
      expect(usageRecordsRepository.delete).toHaveBeenCalledWith(expect.objectContaining({ id: 'entry-1' }));
      expect(billingNotificationPublisher.publish).toHaveBeenCalledWith(
        'usage.deleted',
        expect.objectContaining({ usageRecordId: 'entry-1' }),
      );
    });
  });
});
