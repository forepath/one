import { createAgenstraControllerStackModule } from '../../contributors/agenstra-controller/agenstra-controller.stack';
import { createAgenstraManagerStackModule } from '../../contributors/agenstra-manager/agenstra-manager.stack';
import { IntegratedStackRegistryService } from '../../services/integrated-stack-registry.service';
import { TaxCalculationService } from '../../services/tax-calculation.service';
import { TaxRateConfigService } from '../../services/tax-rate-config.service';
import { resetIntegratedStackKeyAliases } from '../../utils/scripts/integrated-provisioning-service';

import {
  SubscriptionOrderPreparationService,
  type PreparedPlanOrderContext,
} from './subscription-order-preparation.service';

// Servers are only ordered from providers with platform credentials.
const savedTokens = { hetzner: process.env['HETZNER_API_TOKEN'], digitalOcean: process.env['DIGITALOCEAN_API_TOKEN'] };

beforeAll(() => {
  process.env['HETZNER_API_TOKEN'] = 'test-token';
  process.env['DIGITALOCEAN_API_TOKEN'] = 'test-token';
});

afterAll(() => {
  for (const [key, value] of [
    ['HETZNER_API_TOKEN', savedTokens.hetzner],
    ['DIGITALOCEAN_API_TOKEN', savedTokens.digitalOcean],
  ] as const) {
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
});

describe('SubscriptionOrderPreparationService.priceInCurrency', () => {
  const invoiceTaxContextService = {
    resolveForUser: jest.fn().mockResolvedValue({
      treatment: {
        taxMode: 'domestic_vat',
        taxCountryCode: 'DE',
        chargeVat: true,
        invoiceNote: '',
        einvoiceTaxCategoryCode: 'S',
        issuerIsInEu: true,
      },
      forceChargeNonEuIssuerEuB2b: false,
    }),
  };
  const providerServerTypesService = { getServerTypes: jest.fn().mockResolvedValue([]) };
  const subscriptionCurrencyPricing = { planPeriodNet: jest.fn(), addonPeriodPrice: jest.fn() };

  function service(withCurrencyPricing = true) {
    return new SubscriptionOrderPreparationService(
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      providerServerTypesService as never,
      {} as never,
      new TaxCalculationService(new TaxRateConfigService()),
      invoiceTaxContextService as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      (withCurrencyPricing ? subscriptionCurrencyPricing : undefined) as never,
    );
  }

  const addon = { id: 'addon-1', name: 'Backup', basePrice: '5' };
  const prepared = {
    plan: { id: 'plan-1', taxCategory: 'standard', billingIntervalType: 'month', billingIntervalValue: 1 },
    selectedAddons: [addon],
    effectiveConfig: {},
    periodUnitPriceNet: 18,
    periodTotalPrice: 15.47,
    pricingSnapshot: { basePrice: 10, marginPercent: 20, marginFixed: 1, totalPrice: 13, grandTotal: 18 },
  } as unknown as PreparedPlanOrderContext;

  beforeEach(() => jest.clearAllMocks());

  it('keeps EUR unchanged without any currency pricing', async () => {
    await expect(service().priceInCurrency(prepared, 'user-1', 'EUR')).resolves.toEqual({
      pricingSnapshot: prepared.pricingSnapshot,
      periodUnitPriceNet: 18,
      periodTotalPrice: 15.47,
    });
    expect(subscriptionCurrencyPricing.planPeriodNet).not.toHaveBeenCalled();
  });

  it('prices plan, addons, totals and tax in the offer currency', async () => {
    subscriptionCurrencyPricing.planPeriodNet.mockResolvedValue(14.3);
    subscriptionCurrencyPricing.addonPeriodPrice.mockResolvedValue(5.5);

    const result = await service().priceInCurrency(prepared, 'user-1', 'usd');

    expect(subscriptionCurrencyPricing.planPeriodNet).toHaveBeenCalledWith(
      expect.objectContaining({ currency: 'USD', plan: prepared.plan }),
    );
    expect(subscriptionCurrencyPricing.addonPeriodPrice).toHaveBeenCalledWith(addon, prepared.plan, 'USD');
    expect(result.periodUnitPriceNet).toBe(19.8);
    expect(result.periodTotalPrice).toBeCloseTo(17.02, 2);
    expect(result.pricingSnapshot).toEqual(
      expect.objectContaining({
        currency: 'USD',
        basePrice: 10,
        totalPrice: 14.3,
        addonLines: [{ addonId: 'addon-1', name: 'Backup', periodPrice: 5.5 }],
        addonsTotal: 5.5,
        grandTotal: 19.8,
        taxRate: 19,
        periodUnitPriceNet: 19.8,
      }),
    );
    expect((result.pricingSnapshot as { totalGross: number }).totalGross).toBeCloseTo(23.56, 2);
  });

  it('refuses other currencies without the currency pricing service', async () => {
    await expect(service(false).priceInCurrency(prepared, 'user-1', 'USD')).rejects.toThrow(/not available/);
  });
});

describe('SubscriptionOrderPreparationService.prepareForUser plan activity', () => {
  const customerProfilesService = {
    getByUserId: jest.fn().mockResolvedValue({ id: 'profile-1' }),
    isProfileComplete: jest.fn().mockReturnValue(true),
  };
  const servicePlansRepository = { findByIdOrThrow: jest.fn() };

  function service() {
    return new SubscriptionOrderPreparationService(
      customerProfilesService as never,
      servicePlansRepository as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );
  }

  beforeEach(() => {
    servicePlansRepository.findByIdOrThrow.mockResolvedValue({ id: 'plan-1', isActive: false, serviceTypeId: null });
  });

  it('rejects self-service orders for a deactivated plan', async () => {
    await expect(service().prepareForUser('user-1', { planId: 'plan-1' } as never)).rejects.toThrow(
      /no longer available/,
    );
  });

  it('lets offers use a deactivated plan when allowInactivePlan is set', async () => {
    // Gets past the activity check: the billing-only plan then rejects the addon selection instead.
    await expect(
      service().prepareForUser('user-1', { planId: 'plan-1', addonIds: ['addon-1'] } as never, {
        allowInactivePlan: true,
      }),
    ).rejects.toThrow(/Addons are not supported/);
  });

  it('ignores the backorder preference for a billing-only plan instead of rejecting the order', async () => {
    servicePlansRepository.findByIdOrThrow.mockResolvedValue({ id: 'plan-1', isActive: true, serviceTypeId: null });
    // The tax context is the next step after the old rejection: reaching it proves the order went on.
    const invoiceTaxContextService = { resolveForUser: jest.fn().mockRejectedValue(new Error('reached tax context')) };
    const prep = new SubscriptionOrderPreparationService(
      customerProfilesService as never,
      servicePlansRepository as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      invoiceTaxContextService as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );

    await expect(prep.prepareForUser('user-1', { planId: 'plan-1', autoBackorder: true } as never)).rejects.toThrow(
      'reached tax context',
    );
    expect(invoiceTaxContextService.resolveForUser).toHaveBeenCalledWith('user-1');
  });
});

describe('SubscriptionOrderPreparationService.prepareForUser identity provider settings', () => {
  const customerProfilesService = {
    getByUserId: jest.fn().mockResolvedValue({ id: 'profile-1' }),
    isProfileComplete: jest.fn().mockReturnValue(true),
  };
  const servicePlansRepository = { findByIdOrThrow: jest.fn() };
  const serviceTypesRepository = { findByIdOrThrow: jest.fn().mockResolvedValue({ id: 'st-1' }) };
  const addonService = {
    resolveOrderAddonSelection: jest.fn().mockResolvedValue({ compatible: [] }),
    orderProviderSupportsAddons: jest.fn().mockResolvedValue(true),
  };
  const addonChildren = {
    expandPlanOrderAddons: jest
      .fn()
      .mockResolvedValue({ addonIds: [], impliedIds: [], requiredBy: {}, allowedIds: [] }),
  };
  const providerCatalogDispatchService = { requiresProvisioning: jest.fn().mockReturnValue(false) };
  const providerRegistry = { getProvider: jest.fn().mockReturnValue(undefined) };
  const saml = { idpSsoUrl: 'https://idp.example.com/sso', idpCert: 'QUJD' };
  const stacks = new IntegratedStackRegistryService();

  stacks.register(createAgenstraControllerStackModule());
  stacks.register(createAgenstraManagerStackModule());

  afterAll(() => {
    resetIntegratedStackKeyAliases();
  });

  function service() {
    return new SubscriptionOrderPreparationService(
      customerProfilesService as never,
      servicePlansRepository as never,
      serviceTypesRepository as never,
      addonService as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      providerCatalogDispatchService as never,
      providerRegistry as never,
      addonChildren as never,
      {} as never,
      undefined,
      undefined,
      stacks,
    );
  }

  function orderPlan(providerConfigDefaults: Record<string, unknown>) {
    servicePlansRepository.findByIdOrThrow.mockResolvedValue({
      id: 'plan-1',
      isActive: true,
      serviceTypeId: 'st-1',
      providerConfigDefaults,
    });
  }

  it('rejects a SAML console stack without the IdP entity id before the order is placed', async () => {
    orderPlan({ service: 'agenstra-controller' });

    await expect(
      service().prepareForUser('user-1', {
        planId: 'plan-1',
        requestedConfig: { authenticationMethod: 'saml', saml },
      } as never),
    ).rejects.toThrow(/saml.idpIssuer/);
  });

  it('rejects an OIDC manager stack without client id or audience', async () => {
    orderPlan({ service: 'agenstra-manager' });

    await expect(
      service().prepareForUser('user-1', {
        planId: 'plan-1',
        requestedConfig: { authenticationMethod: 'oidc', oidc: { issuer: 'https://idp.example.com' } },
      } as never),
    ).rejects.toThrow(/oidc.audience/);
  });

  it('rejects stacks that are not registered (e.g. an external stack that is no longer loaded)', async () => {
    orderPlan({ service: 'acme-stack' });

    await expect(
      service().prepareForUser('user-1', { planId: 'plan-1', requestedConfig: {} } as never),
    ).rejects.toThrow('The selected provisioning option is not available');
  });
});

describe('SubscriptionOrderPreparationService.prepareForUser OS image selection', () => {
  const customerProfilesService = {
    getByUserId: jest.fn().mockResolvedValue({ id: 'profile-1' }),
    isProfileComplete: jest.fn().mockReturnValue(true),
  };
  const servicePlansRepository = { findByIdOrThrow: jest.fn() };
  const serviceTypesRepository = {
    findByIdOrThrow: jest.fn().mockResolvedValue({ id: 'st-1', provider: 'hetzner', providerDefaults: {} }),
  };
  const selectedAddon = { id: 'addon-1', name: 'Backup', basePrice: '0', compatibleOsImages: ['ubuntu-*'] };
  const addonService = {
    resolveOrderAddonSelection: jest.fn(),
    orderProviderSupportsAddons: jest.fn().mockResolvedValue(true),
  };
  const addonChildren = {
    expandPlanOrderAddons: jest.fn(),
  };
  const availabilityService = { checkAvailability: jest.fn().mockResolvedValue({ isAvailable: true }) };
  const providerServerTypesService = { getServerTypes: jest.fn().mockResolvedValue([]) };
  const pricingService = {
    calculate: jest.fn().mockReturnValue({ basePrice: 10, marginPercent: 0, marginFixed: 0, totalPrice: 10 }),
  };
  const invoiceTaxContextService = {
    resolveForUser: jest.fn().mockResolvedValue({
      treatment: {
        taxMode: 'domestic_vat',
        taxCountryCode: 'DE',
        chargeVat: true,
        invoiceNote: '',
        einvoiceTaxCategoryCode: 'S',
        issuerIsInEu: true,
      },
      forceChargeNonEuIssuerEuB2b: false,
    }),
  };
  const providerCatalogDispatchService = {
    requiresProvisioning: jest.fn((provider?: string) => provider === 'hetzner'),
  };
  const providerRegistry = { getProvider: jest.fn().mockReturnValue(undefined) };
  const osImageSelection = { resolveOrderOsImage: jest.fn() };

  function service(withOsImageSelection = true) {
    return new SubscriptionOrderPreparationService(
      customerProfilesService as never,
      servicePlansRepository as never,
      serviceTypesRepository as never,
      addonService as never,
      availabilityService as never,
      {} as never,
      providerServerTypesService as never,
      pricingService as never,
      new TaxCalculationService(new TaxRateConfigService()),
      invoiceTaxContextService as never,
      providerCatalogDispatchService as never,
      providerRegistry as never,
      addonChildren as never,
      { assertServerTypeOffered: jest.fn(), monthlyBase: jest.fn().mockResolvedValue(null) } as never,
      undefined,
      (withOsImageSelection ? osImageSelection : undefined) as never,
    );
  }

  function orderPlan(overrides: Record<string, unknown> = {}) {
    servicePlansRepository.findByIdOrThrow.mockResolvedValue({
      id: 'plan-1',
      name: 'Plan',
      isActive: true,
      serviceTypeId: 'st-1',
      billingIntervalType: 'month',
      billingIntervalValue: 1,
      basePrice: '10',
      providerConfigDefaults: { service: 'none', osImage: 'ubuntu-24.04' },
      ...overrides,
    });
  }

  beforeEach(() => {
    jest.clearAllMocks();
    addonChildren.expandPlanOrderAddons.mockResolvedValue({
      addonIds: ['addon-1'],
      impliedIds: [],
      requiredBy: {},
      allowedIds: ['addon-1'],
    });
    addonService.resolveOrderAddonSelection.mockResolvedValue({ compatible: [selectedAddon] });
    osImageSelection.resolveOrderOsImage.mockResolvedValue({
      osImage: 'ubuntu-24.04',
      osImageProviderRef: 'ubuntu-24.04',
    });
  });

  it('strips the requested osImage when the plan flag is off', async () => {
    orderPlan({ allowCustomerOsImageSelection: false });

    const result = await service().prepareForUser('user-1', {
      planId: 'plan-1',
      requestedConfig: { osImage: 'debian-12' },
    } as never);

    expect(result.sanitizedRequested).not.toHaveProperty('osImage');
    expect(osImageSelection.resolveOrderOsImage).toHaveBeenCalledWith(
      expect.objectContaining({ requestedOsImage: null }),
    );
  });

  it('passes the requested osImage when the plan flag is on', async () => {
    orderPlan({ allowCustomerOsImageSelection: true });

    const result = await service().prepareForUser('user-1', {
      planId: 'plan-1',
      requestedConfig: { osImage: 'Debian-12' },
    } as never);

    expect(result.sanitizedRequested.osImage).toBe('Debian-12');
    expect(osImageSelection.resolveOrderOsImage).toHaveBeenCalledWith(
      expect.objectContaining({ requestedOsImage: 'debian-12' }),
    );
  });

  it('never takes prices or platform settings from the request', async () => {
    orderPlan({ providerConfigDefaults: { service: 'none', serverType: 'cx22', region: 'fsn1', firewallId: 7 } });

    const result = await service().prepareForUser('user-1', {
      planId: 'plan-1',
      requestedConfig: {
        billingBasePrice: 0,
        billingCurrencyPricing: { source: 'fixed' },
        firewallId: 1,
        diskSizeGb: 4096,
      },
    } as never);

    expect(result.effectiveConfig).not.toHaveProperty('billingBasePrice');
    expect(result.effectiveConfig).not.toHaveProperty('billingCurrencyPricing');
    expect(result.effectiveConfig).not.toHaveProperty('diskSizeGb');
    expect(result.effectiveConfig.firewallId).toBe(7);
  });

  it('refuses providers without platform credentials', async () => {
    orderPlan();
    delete process.env['HETZNER_API_TOKEN'];

    try {
      await expect(service().prepareForUser('user-1', { planId: 'plan-1' } as never)).rejects.toThrow(
        /currently not available/,
      );
    } finally {
      process.env['HETZNER_API_TOKEN'] = 'test-token';
    }
  });

  it('never keeps a client-sent osImageProviderRef', async () => {
    orderPlan({ allowCustomerOsImageSelection: true });
    osImageSelection.resolveOrderOsImage.mockResolvedValue(null);

    const result = await service().prepareForUser('user-1', {
      planId: 'plan-1',
      requestedConfig: { osImage: 'ubuntu-24.04', osImageProviderRef: 'evil-image' },
    } as never);

    expect(result.effectiveConfig).not.toHaveProperty('osImageProviderRef');
    expect(result.effectiveConfig).not.toHaveProperty('osImage');
  });

  it('stores the resolved osImage and provider ref in effectiveConfig', async () => {
    orderPlan({ allowCustomerOsImageSelection: true });
    osImageSelection.resolveOrderOsImage.mockResolvedValue({
      osImage: 'debian-12',
      osImageProviderRef: 'debian-12-ref',
    });

    const result = await service().prepareForUser('user-1', {
      planId: 'plan-1',
      requestedConfig: { osImage: 'debian-12', osImageProviderRef: 'client-ref' },
    } as never);

    expect(result.effectiveConfig.osImage).toBe('debian-12');
    expect(result.effectiveConfig.osImageProviderRef).toBe('debian-12-ref');
  });

  it('passes the selected addons and the provisioning selection to resolveOrderOsImage', async () => {
    orderPlan({ providerConfigDefaults: { service: 'none', serverType: 'cx22', region: 'fsn1' } });

    await service().prepareForUser('user-1', { planId: 'plan-1' } as never);

    expect(osImageSelection.resolveOrderOsImage).toHaveBeenCalledWith(
      expect.objectContaining({
        plan: expect.objectContaining({ id: 'plan-1' }),
        provider: 'hetzner',
        addons: [selectedAddon],
        selection: { service: 'none', scriptId: null },
        serverType: 'cx22',
        region: 'fsn1',
      }),
    );
  });

  it('leaves the config without OS image keys when the selection service is absent', async () => {
    orderPlan({ allowCustomerOsImageSelection: true });

    const result = await service(false).prepareForUser('user-1', {
      planId: 'plan-1',
      requestedConfig: { osImage: 'ubuntu-24.04' },
    } as never);

    expect(osImageSelection.resolveOrderOsImage).not.toHaveBeenCalled();
    expect(result.effectiveConfig).not.toHaveProperty('osImage');
    expect(result.effectiveConfig).not.toHaveProperty('osImageProviderRef');
  });
});
