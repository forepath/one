import { BadRequestException } from '@nestjs/common';

import { MeterService } from './meter.service';

describe('MeterService', () => {
  const metersRepository = {
    create: jest.fn(),
    update: jest.fn(),
    findByIdOrThrow: jest.fn(),
    findByKey: jest.fn(),
    delete: jest.fn(),
  };
  const servicePlanMetersRepository = {
    countByMeterId: jest.fn(),
    findByPlanId: jest.fn(),
    findByPlanAndMeter: jest.fn(),
    findByPlanAndMeterOrThrow: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
    deleteByPlanAndMeter: jest.fn(),
  };
  const addonMetersRepository = {
    countByMeterId: jest.fn(),
    findByAddonId: jest.fn(),
    findByAddonAndMeter: jest.fn(),
    findByAddonAndMeterOrThrow: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
    deleteByAddonAndMeter: jest.fn(),
  };
  const serviceTypeMetersRepository = {
    countByMeterId: jest.fn(),
    findByServiceTypeId: jest.fn(),
    findByServiceTypeAndMeter: jest.fn(),
    findByServiceTypeAndMeterOrThrow: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    deleteByServiceTypeAndMeter: jest.fn(),
  };
  const usageRecordsRepository = {
    countByMeterId: jest.fn(),
  };
  const billingNotificationPublisher = {
    publish: jest.fn(),
  };
  const addonModuleRegistry = {
    get: jest.fn(),
  };
  const providerRegistry = {
    getProvider: jest.fn(),
  };
  const billingSearchIndexService = { scheduleUpsert: jest.fn(), scheduleDelete: jest.fn() };
  const service = new MeterService(
    metersRepository as never,
    servicePlanMetersRepository as never,
    addonMetersRepository as never,
    serviceTypeMetersRepository as never,
    usageRecordsRepository as never,
    billingNotificationPublisher as never,
    addonModuleRegistry as never,
    providerRegistry as never,
    billingSearchIndexService as never,
  );
  const catalogMeter = {
    id: 'meter-1',
    key: 'traffic',
    name: 'Traffic',
    description: null,
    unitLabel: 'GB',
    aggregator: 'max' as const,
    defaultUnitPriceNet: '0.01',
    defaultIncludedUsage: '100',
    isActive: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('blocks delete when meter is still referenced', async () => {
    metersRepository.findByIdOrThrow.mockResolvedValue({ id: 'meter-1', key: 'traffic' });
    servicePlanMetersRepository.countByMeterId.mockResolvedValue(1);
    addonMetersRepository.countByMeterId.mockResolvedValue(0);
    serviceTypeMetersRepository.countByMeterId.mockResolvedValue(0);
    usageRecordsRepository.countByMeterId.mockResolvedValue(0);

    await expect(service.deleteMeter('meter-1')).rejects.toThrow(BadRequestException);
    expect(metersRepository.delete).not.toHaveBeenCalled();
  });

  it('publishes meter.created on create', async () => {
    metersRepository.findByKey.mockResolvedValue(null);
    metersRepository.create.mockResolvedValue(catalogMeter);

    await service.createMeter({
      key: 'traffic',
      name: 'Traffic',
      aggregator: 'max',
      defaultUnitPriceNet: 0.01,
    });

    expect(billingNotificationPublisher.publish).toHaveBeenCalledWith(
      'meter.created',
      expect.objectContaining({
        meterId: 'meter-1',
        key: 'traffic',
        defaultIncludedUsage: 100,
      }),
    );
  });

  it('mapMeterToResponse exposes defaultIncludedUsage', () => {
    const mapped = service.mapMeterToResponse(catalogMeter as never);

    expect(mapped.defaultIncludedUsage).toBe(100);
    expect(mapped.defaultUnitPriceNet).toBe(0.01);
  });

  it('ensureCatalogMeter returns existing meter without clobbering defaults', async () => {
    metersRepository.findByKey.mockResolvedValue(catalogMeter);

    const result = await service.ensureCatalogMeter({
      key: 'traffic',
      name: 'New name',
      aggregator: 'avg',
      defaultUnitPriceNet: 9.99,
    });

    expect(result).toBe(catalogMeter);
    expect(metersRepository.create).not.toHaveBeenCalled();
  });

  it('ensureCatalogMeter creates missing catalog meters', async () => {
    metersRepository.findByKey.mockResolvedValue(null);
    metersRepository.create.mockResolvedValue(catalogMeter);

    await service.ensureCatalogMeter({
      key: 'traffic',
      name: 'Traffic',
      aggregator: 'max',
      defaultUnitPriceNet: 0.01,
    });

    expect(metersRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        key: 'traffic',
        name: 'Traffic',
        aggregator: 'max',
        defaultUnitPriceNet: '0.01',
        defaultIncludedUsage: '0',
        isActive: true,
      }),
    );
  });

  it('mapAttachedMeter resolves included usage override like unit price', () => {
    const mapped = service.mapAttachedMeter(
      {
        unitPriceNet: '0.02',
        includedUsage: '50',
        source: 'manual',
        required: false,
      } as never,
      catalogMeter as never,
    );

    expect(mapped.defaultIncludedUsage).toBe(100);
    expect(mapped.includedUsageOverride).toBe(50);
    expect(mapped.effectiveIncludedUsage).toBe(50);
    expect(mapped.effectiveUnitPriceNet).toBe(0.02);
  });

  it('mapAttachedMeter inherits catalog included usage when override is null', () => {
    const mapped = service.mapAttachedMeter(
      {
        unitPriceNet: null,
        includedUsage: null,
        source: 'manual',
        required: false,
      } as never,
      catalogMeter as never,
    );

    expect(mapped.includedUsageOverride).toBeNull();
    expect(mapped.effectiveIncludedUsage).toBe(100);
  });

  it('attachPlanMeter stores includedUsage and publishes it', async () => {
    metersRepository.findByIdOrThrow.mockResolvedValue(catalogMeter);
    servicePlanMetersRepository.findByPlanAndMeter.mockResolvedValue(null);
    servicePlanMetersRepository.create.mockResolvedValue({
      id: 'link-1',
      servicePlanId: 'plan-1',
      meterId: 'meter-1',
      unitPriceNet: '0.02',
      includedUsage: '25',
      source: 'manual',
      required: false,
    });

    const result = await service.attachPlanMeter('plan-1', 'meter-1', 0.02, 25);

    expect(servicePlanMetersRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        unitPriceNet: '0.02',
        includedUsage: '25',
      }),
    );
    expect(billingNotificationPublisher.publish).toHaveBeenCalledWith(
      'service_plan.meter_attached',
      expect.objectContaining({ includedUsage: 25, unitPriceNet: 0.02 }),
    );
    expect(result.effectiveIncludedUsage).toBe(25);
  });

  it('syncAddonModuleMeters sideloads required module meters', async () => {
    addonModuleRegistry.get.mockReturnValue({
      key: 'backup',
      displayName: 'Backup',
      meters: [{ key: 'traffic', name: 'Traffic', aggregator: 'max', defaultUnitPriceNet: 0.01 }],
    });
    metersRepository.findByKey.mockResolvedValue(catalogMeter);
    addonMetersRepository.findByAddonId.mockResolvedValueOnce([]).mockResolvedValueOnce([
      {
        id: 'link-1',
        addonId: 'addon-1',
        meterId: 'meter-1',
        unitPriceNet: null,
        source: 'module',
        required: true,
        meter: catalogMeter,
      },
    ]);
    addonMetersRepository.create.mockResolvedValue({
      id: 'link-1',
      addonId: 'addon-1',
      meterId: 'meter-1',
      unitPriceNet: null,
      source: 'module',
      required: true,
    });

    const result = await service.syncAddonModuleMeters({
      id: 'addon-1',
      implementationType: 'module',
      moduleKey: 'backup',
    } as never);

    expect(addonMetersRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        addonId: 'addon-1',
        meterId: 'meter-1',
        source: 'module',
        required: true,
        includedUsage: null,
      }),
    );
    expect(result).toHaveLength(1);
    expect(result[0].required).toBe(true);
    expect(result[0].source).toBe('module');
  });

  it('syncServiceTypeProviderMeters sideloads required provider meters', async () => {
    providerRegistry.getProvider.mockReturnValue({
      id: 'hetzner',
      displayName: 'Hetzner',
      meters: [{ key: 'traffic', name: 'Traffic', aggregator: 'max', defaultUnitPriceNet: 0.01 }],
    });
    metersRepository.findByKey.mockResolvedValue(catalogMeter);
    serviceTypeMetersRepository.findByServiceTypeId.mockResolvedValueOnce([]).mockResolvedValueOnce([
      {
        id: 'link-1',
        serviceTypeId: 'st-1',
        meterId: 'meter-1',
        unitPriceNet: null,
        source: 'provider',
        required: true,
        meter: catalogMeter,
      },
    ]);
    serviceTypeMetersRepository.create.mockResolvedValue({
      id: 'link-1',
      serviceTypeId: 'st-1',
      meterId: 'meter-1',
      unitPriceNet: null,
      source: 'provider',
      required: true,
    });

    const result = await service.syncServiceTypeProviderMeters({
      id: 'st-1',
      provider: 'hetzner',
    } as never);

    expect(serviceTypeMetersRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        serviceTypeId: 'st-1',
        meterId: 'meter-1',
        source: 'provider',
        required: true,
      }),
    );
    expect(result[0].source).toBe('provider');
    expect(result[0].required).toBe(true);
  });

  it('rejects detach of required service type meters', async () => {
    serviceTypeMetersRepository.findByServiceTypeAndMeterOrThrow.mockResolvedValue({
      id: 'link-1',
      required: true,
      source: 'provider',
    });

    await expect(service.detachServiceTypeMeter('st-1', 'meter-1')).rejects.toThrow(BadRequestException);
    expect(serviceTypeMetersRepository.deleteByServiceTypeAndMeter).not.toHaveBeenCalled();
  });

  it('rejects detach of required addon meters', async () => {
    addonMetersRepository.findByAddonAndMeterOrThrow.mockResolvedValue({
      id: 'link-1',
      required: true,
      source: 'module',
    });

    await expect(service.detachAddonMeter('addon-1', 'meter-1')).rejects.toThrow(BadRequestException);
    expect(addonMetersRepository.deleteByAddonAndMeter).not.toHaveBeenCalled();
  });

  it('listEffectivePlanMeters unions plan and service-type meters', async () => {
    servicePlanMetersRepository.findByPlanId.mockResolvedValue([
      {
        id: 'plan-link',
        meterId: 'meter-plan',
        unitPriceNet: null,
        source: 'manual',
        required: false,
        meter: { ...catalogMeter, id: 'meter-plan', key: 'plan-only' },
      },
    ]);
    serviceTypeMetersRepository.findByServiceTypeId.mockResolvedValue([
      {
        id: 'type-link',
        meterId: 'meter-1',
        unitPriceNet: null,
        source: 'provider',
        required: true,
        meter: catalogMeter,
      },
    ]);

    const result = await service.listEffectivePlanMeters('plan-1', 'st-1');

    expect(result).toHaveLength(2);
    expect(result.find((item) => item.meterId === 'meter-1')?.inherited).toBe(true);
    expect(result.find((item) => item.meterId === 'meter-plan')?.inherited).toBeUndefined();
  });

  it('isPlanMeterAttached accepts inherited service-type meters', async () => {
    servicePlanMetersRepository.findByPlanAndMeter.mockResolvedValue(null);
    serviceTypeMetersRepository.findByServiceTypeAndMeter.mockResolvedValue({ id: 'type-link' });

    await expect(service.isPlanMeterAttached('plan-1', 'st-1', 'meter-1')).resolves.toBe(true);
  });

  describe('currency prices of meter overrides', () => {
    const catalogPrices = {
      validatePrice: jest.fn((_type: string, currency: string, amount: number) => ({
        currency: currency.toUpperCase(),
        amount,
      })),
      replaceAll: jest.fn().mockResolvedValue([]),
      deleteForTarget: jest.fn().mockResolvedValue(undefined),
      listForTargets: jest.fn().mockResolvedValue(new Map()),
    };
    const withPrices = new MeterService(
      metersRepository as never,
      servicePlanMetersRepository as never,
      addonMetersRepository as never,
      serviceTypeMetersRepository as never,
      usageRecordsRepository as never,
      billingNotificationPublisher as never,
      addonModuleRegistry as never,
      providerRegistry as never,
      billingSearchIndexService as never,
      catalogPrices as never,
    );
    const link = {
      id: 'link-1',
      servicePlanId: 'plan-1',
      meterId: 'meter-1',
      unitPriceNet: '0.02',
      includedUsage: null,
      source: 'manual',
      required: false,
      meter: catalogMeter,
    };

    beforeEach(() => {
      catalogPrices.listForTargets.mockResolvedValue(new Map());
    });

    it('attach with an own unit price stores the override prices on the link row', async () => {
      metersRepository.findByIdOrThrow.mockResolvedValue(catalogMeter);
      servicePlanMetersRepository.findByPlanAndMeter.mockResolvedValue(null);
      servicePlanMetersRepository.create.mockResolvedValue(link);
      catalogPrices.listForTargets.mockResolvedValue(new Map([['link-1', [{ currency: 'USD', amount: 0.025 }]]]));

      const result = await withPrices.attachPlanMeter('plan-1', 'meter-1', 0.02, null, [
        { currency: 'usd', amount: 0.025 },
      ]);

      expect(catalogPrices.validatePrice).toHaveBeenCalledWith('service_plan_meter', 'usd', 0.025);
      expect(catalogPrices.replaceAll).toHaveBeenCalledWith('service_plan_meter', 'link-1', [
        { currency: 'usd', amount: 0.025 },
      ]);
      expect(result.attachmentId).toBe('link-1');
      expect(result.prices).toEqual([{ currency: 'USD', amount: 0.025 }]);
    });

    it('rejects override prices without an own unit price before anything is stored', async () => {
      await expect(
        withPrices.attachPlanMeter('plan-1', 'meter-1', null, null, [{ currency: 'USD', amount: 1 }]),
      ).rejects.toThrow(BadRequestException);
      expect(servicePlanMetersRepository.create).not.toHaveBeenCalled();
    });

    it('rejects a currency listed twice', async () => {
      await expect(
        withPrices.attachPlanMeter('plan-1', 'meter-1', 0.02, null, [
          { currency: 'USD', amount: 1 },
          { currency: 'usd', amount: 2 },
        ]),
      ).rejects.toThrow(/more than once/);
      expect(servicePlanMetersRepository.create).not.toHaveBeenCalled();
    });

    it('clearing the own unit price removes the override prices', async () => {
      servicePlanMetersRepository.findByPlanAndMeterOrThrow.mockResolvedValue(link);
      servicePlanMetersRepository.update.mockResolvedValue({ ...link, unitPriceNet: null });

      const result = await withPrices.updatePlanMeter('plan-1', 'meter-1', null);

      expect(catalogPrices.deleteForTarget).toHaveBeenCalledWith('service_plan_meter', 'link-1');
      expect(catalogPrices.replaceAll).not.toHaveBeenCalled();
      expect(result.prices).toEqual([]);
    });

    it('update without prices keeps the stored override prices', async () => {
      servicePlanMetersRepository.findByPlanAndMeterOrThrow.mockResolvedValue(link);
      servicePlanMetersRepository.update.mockResolvedValue(link);

      await withPrices.updatePlanMeter('plan-1', 'meter-1', undefined, 10);

      expect(catalogPrices.replaceAll).not.toHaveBeenCalled();
      expect(catalogPrices.deleteForTarget).not.toHaveBeenCalled();
    });

    it('detach and meter delete remove the prices (no foreign key)', async () => {
      servicePlanMetersRepository.findByPlanAndMeterOrThrow.mockResolvedValue(link);
      await withPrices.detachPlanMeter('plan-1', 'meter-1');
      expect(catalogPrices.deleteForTarget).toHaveBeenCalledWith('service_plan_meter', 'link-1');

      metersRepository.findByIdOrThrow.mockResolvedValue(catalogMeter);
      servicePlanMetersRepository.countByMeterId.mockResolvedValue(0);
      addonMetersRepository.countByMeterId.mockResolvedValue(0);
      serviceTypeMetersRepository.countByMeterId.mockResolvedValue(0);
      usageRecordsRepository.countByMeterId.mockResolvedValue(0);
      await withPrices.deleteMeter('meter-1');
      expect(catalogPrices.deleteForTarget).toHaveBeenCalledWith('meter', 'meter-1');
    });

    it('lists attached meters with their override prices', async () => {
      addonMetersRepository.findByAddonId.mockResolvedValue([{ ...link, id: 'addon-link', addonId: 'addon-1' }]);
      catalogPrices.listForTargets.mockResolvedValue(new Map([['addon-link', [{ currency: 'GBP', amount: 0.03 }]]]));

      const [meter] = await withPrices.listAddonMeters('addon-1');

      expect(catalogPrices.listForTargets).toHaveBeenCalledWith('addon_meter', ['addon-link']);
      expect(meter).toEqual(
        expect.objectContaining({ attachmentId: 'addon-link', prices: [{ currency: 'GBP', amount: 0.03 }] }),
      );
    });

    it('without the catalog price service (EUR-only wiring) attached meters carry no prices', async () => {
      addonMetersRepository.findByAddonId.mockResolvedValue([{ ...link, id: 'addon-link', addonId: 'addon-1' }]);

      const [meter] = await service.listAddonMeters('addon-1');

      expect(meter).not.toHaveProperty('prices');
    });
  });

  describe.each([
    ['plan', 'PlanMeter', servicePlanMetersRepository, 'PlanAndMeter', 'service_plan'],
    ['add-on', 'AddonMeter', addonMetersRepository, 'AddonAndMeter', 'addon'],
    ['service type', 'ServiceTypeMeter', serviceTypeMetersRepository, 'ServiceTypeAndMeter', 'service_type'],
  ] as const)('meter of a %s', (_name, method, links, key, event) => {
    const api = service as any;
    const repository = links as any;
    const link = { id: 'link-1', meterId: 'meter-1', unitPriceNet: '0.5', includedUsage: '10', meter: catalogMeter };

    beforeEach(() => {
      metersRepository.findByIdOrThrow.mockResolvedValue(catalogMeter);
      repository[`findBy${key}`].mockResolvedValue(null);
      repository[`findBy${key}OrThrow`].mockResolvedValue(link);
      repository.create.mockImplementation(async (row: object) => ({ id: 'link-1', ...row }));
      repository.update.mockImplementation(async (_id: string, patch: object) => ({ ...link, ...patch }));
    });

    it('uses the catalog price unless it has its own, also a price of 0', async () => {
      await expect(api[`attach${method}`]('owner', 'meter-1')).resolves.toMatchObject({
        effectiveUnitPriceNet: 0.01,
        effectiveIncludedUsage: 100,
      });
      await expect(api[`attach${method}`]('owner', 'meter-1', 0, 0)).resolves.toMatchObject({
        effectiveUnitPriceNet: 0,
        effectiveIncludedUsage: 0,
      });
      expect(billingNotificationPublisher.publish).toHaveBeenCalledWith(
        `${event}.meter_attached`,
        expect.objectContaining({ meterId: 'meter-1', unitPriceNet: 0, includedUsage: 0 }),
      );
    });

    it('is attached once, and only while the meter is active', async () => {
      repository[`findBy${key}`].mockResolvedValue(link);
      await expect(api[`attach${method}`]('owner', 'meter-1')).rejects.toThrow('already attached');
      metersRepository.findByIdOrThrow.mockResolvedValue({ ...catalogMeter, isActive: false });
      await expect(api[`attach${method}`]('owner', 'meter-1')).rejects.toThrow('inactive');
      expect(repository.create).not.toHaveBeenCalled();
    });

    it('changes only what was sent; null goes back to the catalog', async () => {
      await expect(api[`update${method}`]('owner', 'meter-1', undefined, 5)).resolves.toMatchObject({
        effectiveUnitPriceNet: 0.5,
        effectiveIncludedUsage: 5,
      });
      await expect(api[`update${method}`]('owner', 'meter-1', null)).resolves.toMatchObject({
        effectiveUnitPriceNet: 0.01,
        effectiveIncludedUsage: 10,
      });
    });

    it('is detached unless it is required', async () => {
      await api[`detach${method}`]('owner', 'meter-1');
      expect(repository[`deleteBy${key}`]).toHaveBeenCalledWith('owner', 'meter-1');
      repository[`deleteBy${key}`].mockClear();
      repository[`findBy${key}OrThrow`].mockResolvedValue({ ...link, required: true });
      await expect(api[`detach${method}`]('owner', 'meter-1')).rejects.toThrow('Required meters');
      expect(repository[`deleteBy${key}`]).not.toHaveBeenCalled();
    });
  });

  it('prices in other currencies need an own price, each currency once', async () => {
    const catalogPrices = {
      validatePrice: jest.fn((_target: string, currency: string, amount: number) => ({ currency, amount })),
      replaceAll: jest.fn(),
      deleteForTarget: jest.fn(),
      listForTargets: jest.fn(async () => new Map([['link-1', [{ currency: 'USD', amount: 2 }]]])),
    };
    const priced = Object.assign(Object.create(MeterService.prototype), service, { catalogPrices }) as MeterService;
    const usd = { currency: 'USD', amount: 2 };

    metersRepository.findByIdOrThrow.mockResolvedValue(catalogMeter);
    servicePlanMetersRepository.findByPlanAndMeter.mockResolvedValue(null);
    servicePlanMetersRepository.create.mockImplementation(async (row: object) => ({ id: 'link-1', ...row }));
    await expect(priced.attachPlanMeter('plan-1', 'meter-1', null, null, [usd])).rejects.toThrow('own unit price');
    await expect(priced.attachPlanMeter('plan-1', 'meter-1', 1, null, [usd, usd])).rejects.toThrow('more than once');
    expect(servicePlanMetersRepository.create).not.toHaveBeenCalled();
    await expect(priced.attachPlanMeter('plan-1', 'meter-1', 1, null, [usd])).resolves.toMatchObject({ prices: [usd] });
    expect(catalogPrices.replaceAll).toHaveBeenCalledWith(expect.any(String), 'link-1', [usd]);
    // Without an own price the row has no prices of its own.
    await priced.attachPlanMeter('plan-1', 'meter-1');
    expect(catalogPrices.deleteForTarget).toHaveBeenCalledWith(expect.any(String), 'link-1');
  });
});
