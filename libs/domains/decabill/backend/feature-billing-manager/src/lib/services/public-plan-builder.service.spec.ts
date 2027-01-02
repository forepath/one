import {
  hasCompleteProviderCredentials,
  registerProviderProvisioningDefaults,
} from '@forepath/decabill/backend/util-contributor-host';
import { registerProviderLocationLabels } from '@forepath/shared/backend/util-provisioning-geography';
import { BadRequestException, NotFoundException, ServiceUnavailableException } from '@nestjs/common';

import { BillingIntervalType } from '../entities/service-plan.entity';

import { PricingService } from './pricing.service';
import { ProviderCatalogUnavailableException } from './provider-server-types.service';
import { PublicPlanBuilderService } from './public-plan-builder.service';
import { TaxCalculationService } from './tax-calculation.service';
import { TaxRateConfigService } from './tax-rate-config.service';

const PLAN_ID = '7f0c9c1e-5a51-4b55-9f7e-0d2c0b0f7a10';
const image = (distribution: string, version: string, over = {}) => ({
  id: `${distribution}-${version}`,
  providerImage: `ref-${distribution}`,
  distribution,
  version,
  label: `${distribution} ${version}`,
  architectures: [],
  ...over,
});

function setup(planOverrides: Record<string, unknown> = {}) {
  const plan = {
    id: PLAN_ID,
    isActive: true,
    basePrice: '4',
    marginPercent: '50',
    marginFixed: '1',
    billingIntervalType: BillingIntervalType.MONTH,
    billingIntervalValue: 1,
    serviceTypeId: 'type-1',
    serviceType: { allowedProviders: ['hetzner', 'vultr', 'aws'], providerDefaults: { apiToken: 'secret-token' } },
    allowedProviders: [],
    allowCustomerProviderSelection: true,
    allowCustomerLocationSelection: true,
    allowCustomerServerTypeSelection: true,
    allowedServerTypes: ['cx23', 'cx33'],
    providerConfigDefaults: { serverTypeByProvider: { hetzner: 'cx33' }, geographyByProvider: { hetzner: 'nbg1' } },
    ...planOverrides,
  };
  const type = (id: string, priceMonthly?: number) => ({
    id,
    name: id.toUpperCase(),
    cores: 2,
    memory: 4,
    disk: 40,
    priceMonthly,
    providerPriceMonthly: priceMonthly,
  });
  const mocks = {
    plans: { findById: jest.fn().mockResolvedValue(plan) },
    addons: {
      findByIds: jest.fn().mockResolvedValue([
        {
          id: 'a-opt',
          name: 'Antivirus',
          basePrice: '2',
          isActive: true,
          compatibleProviders: [],
          moduleKey: 'antivirus',
        },
        {
          id: 'a-man',
          name: 'Updates',
          basePrice: '1',
          isActive: true,
          compatibleProviders: [],
          config: { secret: 'x' },
        },
        { id: 'a-off', name: 'Old', basePrice: '1', isActive: false, compatibleProviders: [] },
      ]),
    },
    planPrices: {
      serverTypesForPlan: jest.fn().mockResolvedValue([type('cx23', 4), type('cx33', 8), type('cx99', 99)]),
      assertServerTypeOffered: jest.fn().mockResolvedValue(undefined),
    },
    preview: {
      previewAnonymous: jest.fn().mockResolvedValue({
        basePrice: 8,
        marginPercent: 50,
        marginFixed: 1,
        totalPrice: 13.0000001,
        addonLines: [
          { addonId: 'a-man', name: 'Updates', periodPrice: 1 },
          { addonId: 'a-bad', name: 'Bad', periodPrice: 5, invalid: true },
        ],
        addonsTotal: 1,
        grandTotal: 14,
        taxRate: 19,
        taxTotal: 2.66,
        totalGross: 16.66,
        currency: 'EUR',
      }),
    },
    locations: {
      getLocations: jest.fn().mockResolvedValue([
        { id: 'nbg1', name: 'Nuremberg', country: 'DE' },
        { id: 'hel1', name: 'Helsinki' },
      ]),
    },
    addonService: {
      providerSupportsAddons: () => true,
      getOrderFieldsForAddon: jest.fn().mockReturnValue([]),
    },
    children: {
      expandPlanOrderAddons: jest.fn().mockResolvedValue({ addonIds: ['a-man'], allowedIds: ['a-man', 'a-opt'] }),
    },
    meters: {
      listEffectivePlanMeters: jest.fn().mockResolvedValue([]),
      listAddonMeters: jest.fn().mockImplementation(async (id: string) => (id === 'a-opt' ? [{}] : [])),
    },
    osImages: {
      getCatalog: jest
        .fn()
        .mockResolvedValue([
          image('ubuntu', '24.04'),
          image('ubuntu', '26.04'),
          image('debian', '13', { regions: ['hel1'] }),
          image('rocky', '10', { architectures: ['x86'] }),
          image('fedora', '43'),
        ]),
      compatibilityForOption: jest.fn().mockResolvedValue(['ubuntu>=22.04', 'debian>=12', 'rocky>=9']),
    },
  };
  const service = new PublicPlanBuilderService(
    mocks.plans as never,
    mocks.addons as never,
    mocks.planPrices as never,
    mocks.preview as never,
    new PricingService(),
    new TaxCalculationService(new TaxRateConfigService()),
    { resolveIssuerDefault: jest.fn().mockResolvedValue({}) } as never,
    {
      tenantDefaultCurrency: () => 'EUR',
      deriveAmount: async (amount: number, currency: string) => (currency === 'USD' ? amount * 2 : amount),
      addonBasePrices: async (rows: Array<{ id: string; basePrice: string }>) =>
        new Map(rows.map((row) => [row.id, row.basePrice])),
      addonPeriodPrice: (_addon: unknown, _plan: unknown, price: string) => Number(price),
    } as never,
    mocks.locations as never,
    { getProvider: (id: string) => ({ id, displayName: id === 'hetzner' ? 'Hetzner Cloud' : id }) } as never,
    mocks.addonService as never,
    mocks.children as never,
    mocks.meters as never,
    mocks.osImages as never,
  );

  return { service, plan, ...mocks };
}

jest.mock('@forepath/decabill/backend/util-contributor-host', () => ({
  ...jest.requireActual('@forepath/decabill/backend/util-contributor-host'),
  hasCompleteProviderCredentials: jest.fn(),
}));

describe('PublicPlanBuilderService', () => {
  beforeAll(() => {
    registerProviderProvisioningDefaults('aws', { region: 'eu-central-1', regions: ['eu-central-1', 'us-east-1'] });
    registerProviderLocationLabels('aws', { 'eu-central-1': 'Frankfurt', 'us-east-1': 'Virginia' });
  });

  beforeEach(() => {
    // Only Hetzner and Vultr have platform credentials.
    jest.mocked(hasCompleteProviderCredentials).mockImplementation((id: string) => id === 'hetzner' || id === 'vultr');
  });

  afterEach(() => jest.restoreAllMocks());

  it('offers what the plan allows, with final prices only', async () => {
    const { service } = setup();
    const options = await service.options(PLAN_ID, {});

    expect(options.providers.map((provider) => provider.id)).toEqual(['hetzner', 'vultr']);
    expect(options).toMatchObject({ provider: 'hetzner', region: 'nbg1', serverType: 'cx33', customerCloud: false });
    // (8 + 50 %) + 1
    expect(options.serverTypes).toEqual([
      expect.objectContaining({ id: 'cx23', priceNet: 7 }),
      expect.objectContaining({ id: 'cx33', priceNet: 13, priceGross: 15.47 }),
    ]);
    expect(options.addons.map(({ id, mandatory, usageBased }) => ({ id, mandatory, usageBased }))).toEqual([
      { id: 'a-man', mandatory: true, usageBased: false },
      { id: 'a-opt', mandatory: false, usageBased: true },
    ]);
  });

  it('suggests free add-ons that fit the operating system of the plan', async () => {
    const { service, addons, meters } = setup({ providerConfigDefaults: { osImage: 'ubuntu-24.04' } });
    const addon = (id: string, over = {}) => ({
      id,
      name: id,
      basePrice: '0',
      isActive: true,
      compatibleProviders: [],
      ...over,
    });

    meters.listAddonMeters.mockResolvedValue([]);
    addons.findByIds.mockResolvedValue([
      addon('a-free', { moduleKey: 'application-store', isIntegrated: true, compatibleOsImages: ['ubuntu>=22.04'] }),
      addon('a-other-os', { compatibleOsImages: ['debian'] }),
      addon('a-paid', { basePrice: '2' }),
      addon('a-man', { moduleKey: 'internal-plugin' }),
    ]);

    const options = await service.options(PLAN_ID, {});

    expect(options.addons.filter((entry) => entry.preselected).map(({ id }) => id)).toEqual(['a-free']);
    // Modules of the operator stay unnamed.
    expect(options.addons.flatMap(({ feature }) => feature ?? [])).toEqual(['application-store']);
  });

  it('offers the operating systems that fit plan, region and mandatory add-ons', async () => {
    const { service, addons } = setup({
      allowCustomerOsImageSelection: true,
      allowedOsImages: ['ubuntu-24.04', 'ubuntu-26.04', 'debian-13', 'fedora-43'],
      providerConfigDefaults: { osImage: 'ubuntu-24.04', provisioningOptions: [{ type: 'none' }] },
    });
    const addon = (id: string, compatibleOsImages: string[]) => ({
      id,
      name: id,
      basePrice: '0',
      isActive: true,
      compatibleProviders: [],
      compatibleOsImages,
    });

    addons.findByIds.mockResolvedValue([addon('a-man', []), addon('a-opt', ['ubuntu>=26.04'])]);

    const inHelsinki = await service.options(PLAN_ID, { region: 'hel1' });

    // Fedora fits no provisioning option, Rocky is not allowed on the plan.
    expect(inHelsinki.osImages.map(({ id }) => id)).toEqual(['ubuntu-26.04', 'ubuntu-24.04', 'debian-13']);
    expect(inHelsinki).toMatchObject({ allowCustomerOsImageSelection: true, osImage: 'ubuntu-24.04' });
    expect(inHelsinki.addons.find(({ id }) => id === 'a-opt')?.incompatibleOsImages).toEqual([
      'ubuntu-24.04',
      'debian-13',
    ]);
    expect(JSON.stringify(inHelsinki)).not.toContain('ref-');

    const inNuremberg = await service.options(PLAN_ID, { region: 'nbg1' });

    expect(inNuremberg.osImages.map(({ id }) => id)).not.toContain('debian-13');

    addons.findByIds.mockResolvedValue([addon('a-man', ['debian>=12']), addon('a-opt', [])]);
    await expect(service.options(PLAN_ID, { region: 'hel1' })).resolves.toMatchObject({
      osImages: [expect.objectContaining({ id: 'debian-13' })],
      osImage: 'debian-13',
    });
  });

  it('offers no operating systems without the choice or when the catalog cannot be read', async () => {
    const fixed = setup();

    await expect(fixed.service.options(PLAN_ID, {})).resolves.toMatchObject({
      allowCustomerOsImageSelection: false,
      osImages: [],
      osImage: null,
    });
    expect(fixed.osImages.getCatalog).not.toHaveBeenCalled();

    const open = setup({ allowCustomerOsImageSelection: true });

    open.osImages.getCatalog.mockRejectedValue(new BadRequestException('HETZNER_API_TOKEN is missing'));
    const options = await open.service.options(PLAN_ID, {});

    expect(options).toMatchObject({ allowCustomerOsImageSelection: true, osImages: [], osImage: null });
    expect(JSON.stringify(options)).not.toContain('TOKEN');
  });

  it('offers order fields with fixed choices and leaves out free text and secrets', async () => {
    const { service, addonService } = setup();

    addonService.getOrderFieldsForAddon.mockReturnValue([
      { key: 'API_TOKEN', label: 'Token', required: true, hasDefault: false },
      {
        key: 'MODE',
        label: 'Mode',
        required: false,
        hasDefault: true,
        options: [{ value: 'a', label: 'A' }],
        defaultValue: 'a',
      },
    ]);

    const [addon] = (await service.options(PLAN_ID, {})).addons;

    expect(addon.fields).toEqual([
      { key: 'MODE', label: 'Mode', options: [{ value: 'a', label: 'A' }], defaultValue: 'a' },
    ]);
  });

  it('never exposes provider prices, margins, add-on configuration or credentials', async () => {
    const { service } = setup();
    const text = JSON.stringify([await service.options(PLAN_ID, {}), await service.estimate(PLAN_ID, {})]);

    for (const key of ['margin', 'basePrice', 'priceMonthly', 'providerPrice', 'secret', 'config', 'moduleKey']) {
      expect(text).not.toContain(key);
    }
  });

  it('answers unknown, inactive and unorderable plans alike', async () => {
    const missing = setup();

    missing.plans.findById.mockResolvedValue(null);
    await expect(missing.service.options(PLAN_ID, {})).rejects.toThrow(NotFoundException);
    await expect(setup({ isActive: false }).service.estimate(PLAN_ID, {})).rejects.toThrow('Plan not found');
    await expect(setup({ serviceType: { allowedProviders: ['aws'] } }).service.options(PLAN_ID, {})).rejects.toThrow(
      'Plan not found',
    );
  });

  it('refuses choices the plan does not offer before any price is read', async () => {
    const { service, preview } = setup();

    await expect(service.estimate(PLAN_ID, { provider: 'aws' })).rejects.toThrow(BadRequestException);
    await expect(service.estimate(PLAN_ID, { region: 'mars1' })).rejects.toThrow(BadRequestException);
    await expect(service.estimate(PLAN_ID, { serverType: 'cx99' })).rejects.toThrow(BadRequestException);
    await expect(service.estimate(PLAN_ID, { currency: 'XXQ' })).rejects.toThrow(BadRequestException);
    expect(preview.previewAnonymous).not.toHaveBeenCalled();
  });

  it('estimates with the pricing of orders and leaves out add-ons the provider does not support', async () => {
    const { service, preview } = setup();
    const estimate = await service.estimate(PLAN_ID, { region: 'hel1', serverType: 'cx23', addonIds: ['a-man'] });

    expect(preview.previewAnonymous).toHaveBeenCalledWith('EUR', {
      planId: PLAN_ID,
      addonIds: ['a-man'],
      customerCloud: false,
      requestedConfig: { provider: 'hetzner', region: 'hel1', serverType: 'cx23' },
    });
    expect(estimate).toMatchObject({
      planNet: 13,
      totalNet: 14,
      totalGross: 16.66,
      addons: [{ id: 'a-man', name: 'Updates', priceNet: 1 }],
      selection: { provider: 'hetzner', region: 'hel1', serverType: 'cx23' },
    });
  });

  it('ignores choices a fixed plan does not leave to customers', async () => {
    const { service, preview } = setup({
      allowCustomerProviderSelection: false,
      allowCustomerLocationSelection: false,
      allowCustomerServerTypeSelection: false,
    });

    await service.estimate(PLAN_ID, { provider: 'vultr', region: 'mars1', serverType: 'cx99' });
    expect(preview.previewAnonymous).toHaveBeenCalledWith('EUR', expect.objectContaining({ requestedConfig: {} }));

    const options = await service.options(PLAN_ID, {});

    expect(options.regions.map((region) => region.id)).toEqual(['nbg1']);
    expect(options.serverTypes).toEqual([expect.objectContaining({ id: 'cx33', priceNet: null })]);
  });

  it('offers own cloud accounts with every provider when the price does not depend on the server', async () => {
    const { service, planPrices } = setup({
      customerCloudAccountMode: 'optional',
      customerCloudPricingMode: 'custom',
      customerCloudBasePrice: '9',
    });
    const options = await service.options(PLAN_ID, { customerCloud: true, provider: 'aws' });

    expect(options.providers.map((provider) => provider.id)).toEqual(['hetzner', 'vultr', 'aws']);
    expect(options).toMatchObject({ customerCloud: true, provider: 'aws', serverTypes: [] });
    expect(planPrices.serverTypesForPlan).not.toHaveBeenCalled();
    await expect(service.options(PLAN_ID, { provider: 'aws' })).rejects.toThrow(BadRequestException);
  });

  it('offers the built-in regions of providers without platform credentials for own cloud accounts', async () => {
    const { service, locations, preview } = setup({
      customerCloudAccountMode: 'optional',
      customerCloudPricingMode: 'custom',
      customerCloudBasePrice: '9',
    });

    locations.getLocations.mockRejectedValue(new BadRequestException('No complete AWS credentials are configured'));

    const options = await service.options(PLAN_ID, { customerCloud: true, provider: 'aws' });

    expect(options.region).toBe('eu-central-1');
    expect(options.regions.map((region) => region.id)).toEqual(expect.arrayContaining(['eu-central-1', 'us-east-1']));
    await service.estimate(PLAN_ID, { customerCloud: true, provider: 'aws', region: 'us-east-1' });
    expect(preview.previewAnonymous).toHaveBeenCalledWith(
      'EUR',
      expect.objectContaining({
        customerCloud: true,
        requestedConfig: expect.objectContaining({ provider: 'aws', region: 'us-east-1' }),
      }),
    );
    await expect(service.estimate(PLAN_ID, { customerCloud: true, provider: 'aws', region: 'mars1' })).rejects.toThrow(
      BadRequestException,
    );
  });

  it('offers every provider for own cloud accounts, whether the price depends on the server or not', async () => {
    const own = { customerCloudAccountMode: 'optional' };
    const providers = async (overrides: Record<string, unknown>, customerCloud: boolean) =>
      (await setup({ ...own, ...overrides }).service.options(PLAN_ID, { customerCloud })).providers.map(({ id }) => id);
    const fixed = { allowCustomerServerTypeSelection: false };

    await expect(providers(fixed, true)).resolves.toEqual(['hetzner', 'vultr', 'aws']);
    await expect(providers(fixed, false)).resolves.toEqual(['hetzner', 'vultr']);
    await expect(providers({}, true)).resolves.toEqual(['hetzner', 'vultr', 'aws']);
    await expect(providers({}, false)).resolves.toEqual(['hetzner', 'vultr']);
    await expect(providers({ ...fixed, autoRecalculatePriceDaily: true }, true)).resolves.toEqual([
      'hetzner',
      'vultr',
      'aws',
    ]);
  });

  it('ignores the own cloud switch on plans that prohibit it', async () => {
    const { service } = setup();

    await expect(service.options(PLAN_ID, { customerCloud: true })).resolves.toMatchObject({ customerCloud: false });
  });

  it('hides why a price list cannot be read', async () => {
    const { service, planPrices, preview } = setup();
    const error = new ProviderCatalogUnavailableException('hetzner', 'HETZNER_API_TOKEN is missing');

    planPrices.serverTypesForPlan.mockRejectedValue(error);
    preview.previewAnonymous.mockRejectedValue(error);
    await expect(service.options(PLAN_ID, {})).resolves.toMatchObject({
      serverTypes: [],
      serverTypesUnavailable: true,
    });
    await expect(service.estimate(PLAN_ID, {})).rejects.toThrow(ServiceUnavailableException);
    await expect(service.estimate(PLAN_ID, {})).rejects.not.toThrow(/TOKEN/);
  });

  describe('providers without platform credentials', () => {
    const own = (over: Record<string, unknown> = {}) => ({
      customerCloudAccountMode: 'optional',
      allowedServerTypes: [],
      providerConfigDefaults: { serverType: 'cx33', serverTypeByProvider: { hetzner: 'cx33', aws: 't3.medium' } },
      ...over,
    });
    const aws = { customerCloud: true, provider: 'aws' };

    it('names the default type of the plan and leaves the list to the order', async () => {
      const { service, planPrices } = setup(own());

      await expect(service.options(PLAN_ID, aws)).resolves.toMatchObject({
        provider: 'aws',
        serverTypes: [],
        serverType: 't3.medium',
        serverTypesAtOrder: true,
      });
      expect(planPrices.serverTypesForPlan).not.toHaveBeenCalled();
    });

    it('promises no list where customers cannot choose', async () => {
      const options = await setup(own({ allowCustomerServerTypeSelection: false })).service.options(PLAN_ID, aws);

      expect(options.serverType).toBe('t3.medium');
      expect(options.serverTypesAtOrder).toBeUndefined();
    });

    it('names no type of another provider and none the plan does not allow', async () => {
      const defaults = { providerConfigDefaults: { serverType: 'cx33' } };

      await expect(setup(own(defaults)).service.options(PLAN_ID, aws)).resolves.toMatchObject({
        serverType: null,
        serverTypesAtOrder: true,
      });
      await expect(setup(own({ allowedServerTypes: ['cx33'] })).service.options(PLAN_ID, aws)).resolves.toMatchObject({
        serverType: null,
      });
    });

    it('preselects a provider with a price', async () => {
      const { service } = setup(own({ allowedProviders: ['aws', 'vultr'] }));

      await expect(service.options(PLAN_ID, { customerCloud: true })).resolves.toMatchObject({ provider: 'vultr' });
    });

    it('leaves a price that depends on the server to the order, without naming the reason', async () => {
      const { service, preview } = setup(own());

      preview.previewAnonymous.mockRejectedValue(new ProviderCatalogUnavailableException('aws', 'AWS_KEY is missing'));

      const estimate = await service.estimate(PLAN_ID, { ...aws, serverType: 't3.medium' });

      expect(estimate).toMatchObject({ priceAtOrder: true, totalGross: 0, selection: { serverType: 't3.medium' } });
      expect(JSON.stringify(estimate)).not.toContain('AWS_KEY');
    });

    it('accepts only the default type: nothing else is known to exist', async () => {
      const { service, preview } = setup(own());

      await expect(service.estimate(PLAN_ID, { ...aws, serverType: 'invented' })).rejects.toThrow(BadRequestException);
      expect(preview.previewAnonymous).not.toHaveBeenCalled();
    });
  });

  describe('plans that allow every server type', () => {
    it('offers the whole list of the provider, except types that cannot be ordered without a price', async () => {
      const { service, planPrices } = setup({ allowedServerTypes: [] });

      planPrices.serverTypesForPlan.mockResolvedValue([
        { id: 'big', name: 'big', cores: 8, memory: 16, disk: 1, priceMonthly: 50 },
        { id: 'free', name: 'free', cores: 1, memory: 1, disk: 1 },
        { id: 'cx33', name: 'cx33', cores: 2, memory: 4, disk: 1, priceMonthly: 8 },
      ]);

      const options = await service.options(PLAN_ID, {});

      expect(options.serverTypes.map(({ id }) => id)).toEqual(['cx33', 'big']);
      expect(options.serverType).toBe('cx33');
    });

    it('looks chosen types up and hides why that failed', async () => {
      const { service, planPrices, preview } = setup({ allowedServerTypes: [] });

      await service.estimate(PLAN_ID, { serverType: 'cx99' });
      expect(planPrices.assertServerTypeOffered).toHaveBeenCalledWith(
        expect.objectContaining({ provider: 'hetzner', region: 'nbg1', serverType: 'cx99' }),
      );
      preview.previewAnonymous.mockClear();
      planPrices.assertServerTypeOffered.mockRejectedValue(new BadRequestException('not available'));
      await expect(service.estimate(PLAN_ID, { serverType: 'invented' })).rejects.toThrow(BadRequestException);
      planPrices.assertServerTypeOffered.mockRejectedValue(
        new ProviderCatalogUnavailableException('hetzner', 'HETZNER_API_TOKEN is missing'),
      );
      await expect(service.estimate(PLAN_ID, { serverType: 'cx99' })).rejects.toThrow(ServiceUnavailableException);
      expect(preview.previewAnonymous).not.toHaveBeenCalled();
    });
  });
});
