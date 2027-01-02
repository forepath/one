import { registerProviderProvisioningDefaults } from '@forepath/decabill/backend/util-contributor-host';

import { PlanInfrastructurePriceService, PlanSelectionNotPricedException } from './plan-infrastructure-price.service';

const CATALOG: Record<string, Record<string, Record<string, number>>> = {
  hetzner: { fsn1: { cx23: 4, cx33: 7 }, sin: { cx23: 6 } },
  vultr: { fra: { 'vc2-1c-1gb': 5 }, sgp: { 'vc2-1c-1gb': 5.5 } },
};

function setup(rows: Array<Record<string, unknown>> = []) {
  const stored = rows.map((row, index) => ({ id: `row-${index}`, isAvailable: true, runDate: '2026-12-01', ...row }));
  const variants = {
    findByPlanId: jest.fn(async () => stored),
    findOne: jest.fn(
      async (_planId: string, key: Record<string, string>) =>
        stored.find((row) => Object.entries(key).every(([name, value]) => (row as never)[name] === value)) ?? null,
    ),
    saveRun: jest.fn(),
  };
  const types = {
    getServerTypes: jest.fn(async (provider: string, _defaults: unknown, options?: { region?: string }) =>
      Object.entries(CATALOG[provider][options?.region ?? Object.keys(CATALOG[provider])[0]] ?? {}).map(
        ([id, priceMonthly]) => ({ id, priceMonthly }),
      ),
    ),
    isRegionalCatalog: jest.fn((provider: string) => provider === 'vultr'),
    isConvertedCatalog: jest.fn((provider: string) => provider === 'vultr'),
  };
  const locations = {
    getLocations: jest.fn(async (provider: string) => Object.keys(CATALOG[provider]).map((id) => ({ id }))),
  };

  return {
    service: new PlanInfrastructurePriceService(variants as never, types as never, locations as never),
    variants,
    types,
    locations,
  };
}

function planOf(overrides: Record<string, unknown> = {}) {
  return {
    id: 'plan-1',
    basePrice: '4.0000',
    autoRecalculatePriceDaily: true,
    allowCustomerProviderSelection: true,
    allowCustomerLocationSelection: true,
    allowCustomerServerTypeSelection: true,
    allowedProviders: ['hetzner', 'vultr'],
    allowedServerTypes: ['cx23', 'vc2-1c-1gb'],
    providerConfigDefaults: {
      serverTypeByProvider: { hetzner: 'cx23', vultr: 'vc2-1c-1gb' },
      geographyByProvider: { hetzner: 'fsn1', vultr: 'fra' },
    },
    serviceType: { provider: 'hetzner', allowedProviders: ['hetzner', 'vultr'], providerDefaults: {} },
    ...overrides,
  } as never;
}

const row = (providerId: string, region: string, serverType: string, basePrice: string) => ({
  providerId,
  region,
  serverType,
  basePrice,
});

describe('PlanInfrastructurePriceService', () => {
  describe('monthlyBase', () => {
    it('uses the stored price of the exact combination without asking the provider', async () => {
      const { service, types } = setup([row('hetzner', 'sin', 'cx23', '5.5000')]);

      await expect(
        service.monthlyBase({ plan: planOf(), provider: 'hetzner', region: 'sin', serverType: 'cx23' }),
      ).resolves.toBe(5.5);
      expect(types.getServerTypes).not.toHaveBeenCalled();
    });

    it('uses the current regional price until the first run stored one', async () => {
      const { service } = setup();

      await expect(
        service.monthlyBase({ plan: planOf(), provider: 'hetzner', region: 'sin', serverType: 'cx23' }),
      ).resolves.toBe(6);
    });

    it('refuses combinations without any price', async () => {
      const { service } = setup();

      await expect(
        service.monthlyBase({ plan: planOf(), provider: 'hetzner', region: 'sin', serverType: 'cx33' }),
      ).rejects.toBeInstanceOf(PlanSelectionNotPricedException);
    });

    it('keeps the plan base price for its default selection while the catalog is down', async () => {
      const { service, types } = setup();

      types.getServerTypes.mockRejectedValue(new Error('down'));

      await expect(
        service.monthlyBase({ plan: planOf(), provider: 'hetzner', serverType: 'cx23' }),
      ).resolves.toBeNull();
      await expect(
        service.monthlyBase({ plan: planOf(), provider: 'vultr', serverType: 'vc2-1c-1gb' }),
      ).rejects.toThrow('down');
    });

    it('leaves plans without recalculation as they were: the region does not change the price', async () => {
      const { service, types, variants } = setup([row('hetzner', 'sin', 'cx23', '99.0000')]);
      const plan = planOf({ autoRecalculatePriceDaily: false });

      await expect(
        service.monthlyBase({ plan, provider: 'hetzner', region: 'sin', serverType: 'cx23', providerDefaults: {} }),
      ).resolves.toBe(4);
      expect(types.getServerTypes).toHaveBeenCalledWith('hetzner', {});
      // Regional catalogs need a region: always the plan's default one.
      await expect(
        service.monthlyBase({ plan, provider: 'vultr', region: 'sgp', serverType: 'vc2-1c-1gb' }),
      ).resolves.toBe(5);
      expect(variants.findOne).not.toHaveBeenCalled();
    });

    it('returns null for fixed-price plans', async () => {
      const { service } = setup();
      const plan = planOf({ autoRecalculatePriceDaily: false, allowCustomerServerTypeSelection: false });

      await expect(service.monthlyBase({ plan, provider: 'hetzner', serverType: 'cx23' })).resolves.toBeNull();
    });
  });

  describe('monthlyBase of unusual selections', () => {
    it('needs a provider and a server type', async () => {
      const { service } = setup();

      await expect(service.monthlyBase({ plan: planOf(), provider: 'hetzner' } as never)).resolves.toBeNull();
      await expect(service.monthlyBase({ plan: planOf(), serverType: 'cx23' } as never)).resolves.toBeNull();
    });

    it('refuses invented regions without asking the provider', async () => {
      registerProviderProvisioningDefaults('hetzner', { regions: ['fsn1', 'sin'] });

      const { service, types, variants } = setup();

      await expect(
        service.monthlyBase({ plan: planOf(), provider: 'hetzner', region: '../moon', serverType: 'cx23' }),
      ).rejects.toBeInstanceOf(PlanSelectionNotPricedException);
      expect(types.getServerTypes).not.toHaveBeenCalled();
      expect(variants.findOne).not.toHaveBeenCalled();
    });

    it('does not use the stored price for another disk size where the disk is billed', async () => {
      const { service, types } = setup([row('vultr', 'fra', 'vc2-1c-1gb', '3.0000')]);
      const selection = { plan: planOf(), provider: 'vultr', region: 'fra', serverType: 'vc2-1c-1gb' };

      await expect(service.monthlyBase(selection)).resolves.toBe(3);
      await expect(service.monthlyBase({ ...selection, diskSizeGb: 500 })).resolves.toBe(5);
      expect(types.getServerTypes).toHaveBeenCalledWith('vultr', undefined, { region: 'fra', diskSizeGb: 500 });
    });
  });

  describe('lowestBase of plans without stored prices', () => {
    it('takes the cheapest allowed server type of the catalog', async () => {
      const { service } = setup([row('hetzner', 'fsn1', 'cx23', '1.0000')]);

      await expect(
        service.lowestBase(planOf({ autoRecalculatePriceDaily: false, allowedServerTypes: ['cx23', 'cx33'] })),
      ).resolves.toBe(4);
    });

    it('is nothing without a choice', async () => {
      const { service } = setup();

      await expect(
        service.lowestBase(planOf({ autoRecalculatePriceDaily: false, allowCustomerServerTypeSelection: false })),
      ).resolves.toBeNull();
    });
  });

  describe('serverTypesForPlan', () => {
    const pricesOf = (types: Array<{ id: string; priceMonthly?: number }>) =>
      Object.fromEntries(types.map(({ id, priceMonthly }) => [id, priceMonthly]));

    it('shows the stored prices of the chosen region, the same ones an order uses', async () => {
      const { service } = setup([
        row('hetzner', 'fsn1', 'cx23', '3.5000'),
        row('hetzner', 'sin', 'cx23', '5.5000'),
        row('vultr', 'fsn1', 'cx33', '1.0000'),
      ]);

      expect(pricesOf(await service.serverTypesForPlan(planOf(), 'hetzner', undefined))).toEqual({
        cx23: 3.5,
        cx33: 7,
      });
      expect(pricesOf(await service.serverTypesForPlan(planOf(), 'hetzner', 'sin'))).toEqual({ cx23: 5.5 });
    });

    it('drops the original provider price where the stored one differs', async () => {
      const { service, types } = setup([row('vultr', 'fra', 'vc2-1c-1gb', '4.5000')]);

      types.getServerTypes.mockResolvedValue([
        { id: 'vc2-1c-1gb', priceMonthly: 5, priceHourly: 0.01, providerPriceMonthly: 6, providerCurrency: 'USD' },
      ] as never);

      await expect(service.serverTypesForPlan(planOf(), 'vultr', 'fra')).resolves.toEqual([
        { id: 'vc2-1c-1gb', priceMonthly: 4.5, currency: 'EUR' },
      ]);
    });

    it('keeps one price for all regions on plans without recalculation', async () => {
      const { service } = setup([row('vultr', 'sgp', 'vc2-1c-1gb', '99.0000')]);
      const plan = planOf({ autoRecalculatePriceDaily: false });

      expect(pricesOf(await service.serverTypesForPlan(plan, 'hetzner', 'sin'))).toEqual({ cx23: 4, cx33: 7 });
      expect(pricesOf(await service.serverTypesForPlan(plan, 'vultr', 'fra'))).toEqual({ 'vc2-1c-1gb': 5 });
      expect(pricesOf(await service.serverTypesForPlan(plan, 'vultr', 'sgp'))).toEqual({ 'vc2-1c-1gb': 5 });
    });
  });

  describe('lowestBase', () => {
    it('takes the cheapest combination customers can order', async () => {
      const { service } = setup([
        row('hetzner', 'fsn1', 'cx23', '4.0000'),
        row('vultr', 'fra', 'vc2-1c-1gb', '3.0000'),
        // Only used by an existing subscription.
        row('hetzner', 'fsn1', 'cx11', '1.0000'),
      ]);

      await expect(service.lowestBase(planOf())).resolves.toBe(3);
      await expect(service.lowestBase(planOf({ allowedProviders: ['hetzner'] }))).resolves.toBe(4);
    });
  });

  describe('run', () => {
    it('stores one price per allowed provider, region and offered type', async () => {
      const { service, variants } = setup();
      const run = await service.run(planOf(), [], '2026-12-02');
      const [, rows, removed] = variants.saveRun.mock.calls[0];

      expect(rows.map((r: never) => Object.values(r).slice(0, 4))).toEqual([
        ['hetzner', 'fsn1', 'cx23', '4.0000'],
        ['hetzner', 'sin', 'cx23', '6.0000'],
        ['vultr', 'fra', 'vc2-1c-1gb', '5.0000'],
        ['vultr', 'sgp', 'vc2-1c-1gb', '5.5000'],
      ]);
      expect(removed).toEqual([]);
      expect(run.defaultBase).toBe(4);
    });

    it('stores only the default parts customers cannot choose', async () => {
      const { service, variants } = setup();

      await service.run(
        planOf({ allowCustomerProviderSelection: false, allowCustomerLocationSelection: false }),
        [],
        '2026-12-02',
      );

      expect(variants.saveRun.mock.calls[0][1]).toHaveLength(1);
    });

    it('keeps updating disallowed combinations in use and drops unused ones', async () => {
      const { service, variants } = setup([
        row('hetzner', 'fsn1', 'cx33', '6.5000'),
        row('hetzner', 'hel1', 'cx43', '9.0000'),
      ]);
      const run = await service.run(
        planOf({ allowedProviders: ['vultr'] }),
        [{ providerId: 'hetzner', region: 'fsn1', serverType: 'cx33' }],
        '2026-12-02',
      );

      expect(run.variants).toContainEqual(
        expect.objectContaining({ serverType: 'cx33', previous: 6.5, next: 7, isOrderable: false }),
      );
      expect(variants.saveRun.mock.calls[0][2]).toEqual(['row-1']);
    });

    it('ignores exchange rate noise and keeps stored prices when a catalog fails', async () => {
      const { service, types, variants } = setup([
        row('vultr', 'fra', 'vc2-1c-1gb', '4.9500'),
        row('hetzner', 'fsn1', 'cx23', '3.0000'),
      ]);
      const read = types.getServerTypes.getMockImplementation()!;

      types.getServerTypes.mockImplementation(async (provider, defaults, options) => {
        if (provider === 'hetzner') {
          throw new Error('down');
        }

        return await read(provider, defaults, options);
      });
      await service.run(planOf({ allowCustomerLocationSelection: false }), [], '2026-12-02');

      expect(variants.saveRun.mock.calls[0][1]).toEqual([
        expect.objectContaining({ providerId: 'hetzner', basePrice: '3.0000', runDate: '2026-12-01' }),
        expect.objectContaining({ providerId: 'vultr', basePrice: '4.9500', runDate: '2026-12-02' }),
      ]);
    });

    it('keeps the known regions when the provider does not list its regions', async () => {
      const { service, variants, locations } = setup([row('hetzner', 'sin', 'cx23', '5.0000')]);

      locations.getLocations.mockRejectedValue(new Error('down'));
      await service.run(planOf({ allowedProviders: ['hetzner'] }), [], '2026-12-02');

      const [, rows, removed] = variants.saveRun.mock.calls[0];

      expect(rows.map((r: { region: string; basePrice: string }) => [r.region, r.basePrice])).toEqual([
        ['fsn1', '4.0000'],
        ['sin', '6.0000'],
      ]);
      expect(removed).toEqual([]);
    });

    it('prices a server with its own disk where the disk is billed', async () => {
      const { service, types } = setup();
      const run = await service.run(planOf(), []);
      const key = { providerId: 'vultr', region: 'fra', serverType: 'vc2-1c-1gb' };

      types.getServerTypes.mockResolvedValue([{ id: 'vc2-1c-1gb', priceMonthly: 25 }]);

      await expect(run.priceOf(key)).resolves.toBe(5);
      await expect(run.priceOf(key, 500)).resolves.toBe(25);
      await expect(run.priceOf({ ...key, serverType: 'gone' }, 500)).resolves.toBeNull();
    });

    it('writes nothing in a dry run', async () => {
      const { service, variants } = setup();

      await service.run(planOf(), []);

      expect(variants.saveRun).not.toHaveBeenCalled();
    });
  });

  describe('plans that allow every server type', () => {
    const any = (over = {}) => planOf({ allowedServerTypes: [], ...over });
    const check = (service: PlanInfrastructurePriceService, over: Record<string, unknown> = {}) =>
      service.assertServerTypeOffered({
        plan: any(),
        provider: 'hetzner',
        region: 'fsn1',
        serverType: 'cx33',
        priced: true,
        ...over,
      } as never);

    it('accepts listed types and refuses invented ones and those of other regions or providers', async () => {
      const { service } = setup();

      await expect(check(service)).resolves.toBeUndefined();
      await expect(check(service, { serverType: 'invented' })).rejects.toBeInstanceOf(PlanSelectionNotPricedException);
      await expect(check(service, { region: 'sin' })).rejects.toBeInstanceOf(PlanSelectionNotPricedException);
      await expect(check(service, { provider: 'vultr' })).rejects.toBeInstanceOf(PlanSelectionNotPricedException);
    });

    it('refuses types without a price only where the plan charges for the server', async () => {
      const { service, types } = setup();

      for (const plan of [any(), any({ autoRecalculatePriceDaily: false })]) {
        types.getServerTypes.mockResolvedValue([{ id: 'cx33' }] as never);
        await expect(check(service, { plan })).rejects.toBeInstanceOf(PlanSelectionNotPricedException);
        await expect(check(service, { plan, priced: false })).resolves.toBeUndefined();
      }
    });

    it('does not ask the provider for the default type or plans with an allow-list', async () => {
      const { service, types } = setup();

      await check(service, { serverType: 'cx23' });
      await check(service, { plan: planOf(), serverType: 'invented' });
      expect(types.getServerTypes).not.toHaveBeenCalled();
    });

    it('takes the cheapest type of the provider as lowest price', async () => {
      const { service } = setup();

      await expect(service.lowestBase(any({ autoRecalculatePriceDaily: false }))).resolves.toBe(4);
    });

    it('stores all types for the default regions, the default type elsewhere and what is in use', async () => {
      const { service, variants } = setup([row('hetzner', 'sin', 'cx23', '6.0000')]);
      const run = await service.run(
        any(),
        [{ providerId: 'hetzner', region: 'sin', serverType: 'cx23' }],
        '2026-12-02',
      );

      expect(
        variants.saveRun.mock.calls[0][1].map((r: Record<string, string>) => `${r.region} ${r.serverType}`),
      ).toEqual(['fsn1 cx23', 'fsn1 cx33', 'sin cx23', 'fra vc2-1c-1gb', 'sgp vc2-1c-1gb']);
      expect(run.variants.every((variant) => variant.isOrderable)).toBe(true);
    });
  });
});
