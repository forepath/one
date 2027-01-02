import type { TaxCalculationApi } from '@decabill/tax-currency-api';
import { BadRequestException, ConflictException } from '@nestjs/common';

import { BillingIntervalType } from '../entities/service-plan.entity';
import { SubscriptionStatus } from '../entities/subscription.entity';
import { SubscriptionOrderPreparationService } from '../offers/services/subscription-order-preparation.service';
import { BackordersRepository } from '../repositories/backorders.repository';
import { ServicePlansRepository } from '../repositories/service-plans.repository';
import { ServiceTypesRepository } from '../repositories/service-types.repository';
import { SubscriptionItemsRepository } from '../repositories/subscription-items.repository';
import { SubscriptionsRepository } from '../repositories/subscriptions.repository';
import { registerTestClouds } from '../testing/clouds.testing';
import { validateConfigSchema } from '../utils/config-validation.utils';
import { normalizeProvisioningService } from '../utils/scripts/script-dispatch.utils';

import { AddonChildrenService } from './addon-children.service';
import { AddonModuleRegistryService } from './addon-module-registry.service';
import { AvailabilityService } from './availability.service';
import { BackorderService } from './backorder.service';
import { BillingScheduleService } from './billing-schedule.service';
import { CancellationPolicyService } from './cancellation-policy.service';
import { CustomerProfilesService } from './customer-profiles.service';
import { IntegratedStackRegistryService } from './integrated-stack-registry.service';
import { PlanInfrastructurePriceService } from './plan-infrastructure-price.service';
import { PricingService } from './pricing.service';
import { ScriptModuleRegistryService } from './script-module-registry.service';
import { ScriptService } from './script.service';
import { SubscriptionService } from './subscription.service';
import { WithdrawalPolicyService } from './withdrawal-policy.service';
import { WithdrawalRefundService } from './withdrawal-refund.service';

jest.mock('../utils/config-validation.utils', () => ({
  validateConfigSchema: jest.fn().mockReturnValue([]),
}));

jest.mock('../utils/scripts/script-dispatch.utils', () => ({
  normalizeProvisioningService: jest.fn().mockImplementation((service?: string) => {
    if (service === 'agenstra-manager' || service === 'custom') {
      return service;
    }

    return 'agenstra-controller';
  }),
}));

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

describe('SubscriptionService', () => {
  beforeAll(() => registerTestClouds());

  const controllerProvisioningDefaults = {
    provisioningOptions: [{ type: 'integrated', service: 'agenstra-controller' }],
  };
  const plansRepository = {
    findByIdOrThrow: jest.fn(),
  } as unknown as ServicePlansRepository;
  const typesRepository = {
    findByIdOrThrow: jest.fn(),
  } as unknown as ServiceTypesRepository;
  const subscriptionsRepository = {
    create: jest.fn(),
    findByIdOrThrow: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
    findAllByUser: jest.fn(),
  } as unknown as SubscriptionsRepository;
  const subscriptionNumberSequencesRepository = {
    nextSubscriptionNumber: jest.fn().mockResolvedValue({ number: 'SUB-000087', numberScope: '__shared__' }),
  };
  const itemsRepository = {
    create: jest.fn(),
    delete: jest.fn(),
    updateProviderReference: jest.fn(),
    updateServerInfoSnapshot: jest.fn(),
    updateProvisioningStatus: jest.fn(),
    updateHostname: jest.fn().mockResolvedValue({}),
    updateSshPrivateKey: jest.fn().mockResolvedValue({}),
    findBySubscription: jest.fn(),
    findBySubscriptionIds: jest.fn(),
    findByIdWithRelations: jest.fn(),
    findPendingProvisioningIds: jest.fn(),
  } as unknown as SubscriptionItemsRepository;
  const scheduleService = new BillingScheduleService();
  const cancellationPolicyService = new CancellationPolicyService();
  const backorderService = {
    create: jest.fn().mockResolvedValue({ id: 'backorder-1' }),
  } as unknown as BackorderService;
  const availabilityService = {
    checkAvailability: jest.fn(),
  } as unknown as AvailabilityService;
  const provisioningService = {
    provision: jest.fn(),
    getServerInfo: jest.fn().mockResolvedValue({ publicIp: '1.2.3.4' }),
    ensurePublicIpForDns: jest.fn(),
  } as any;
  const providerCatalogDispatchService = {
    requiresProvisioning: jest.fn((provider: string) => provider === 'hetzner' || provider === 'digital-ocean'),
    supportsOsImageSelection: jest.fn().mockReturnValue(false),
  } as any;
  const hostnameReservationService = {
    reserveHostname: jest.fn().mockResolvedValue('awesome-armadillo-abc12'),
    releaseHostname: jest.fn().mockResolvedValue(undefined),
  } as any;
  const dnsTarget = { zone: null, baseDomain: 'spirde.com' };
  const serviceHostnameDnsService = {
    resolveTarget: jest.fn().mockResolvedValue(dnsTarget),
    assignTarget: jest.fn().mockResolvedValue(undefined),
    createHostnameRecord: jest.fn().mockResolvedValue(undefined),
  } as any;
  const completeProfile = {
    id: 'cp-1',
    userId: 'user-1',
    firstName: 'John',
    lastName: 'Doe',
    email: 'john@example.com',
    addressLine1: '123 Main St',
    city: 'Berlin',
    country: 'DE',
  };
  const customerProfilesService = {
    getByUserId: jest.fn().mockResolvedValue(completeProfile),
    isProfileComplete: jest.fn().mockReturnValue(true),
  } as unknown as CustomerProfilesService;
  const scriptService = {
    findByIdForProvisioning: jest.fn(),
    resolveEnvironmentVariables: jest.fn(),
  } as unknown as ScriptService;
  const providerServerTypesService = {
    getServerTypes: jest.fn().mockResolvedValue([{ id: 'cx23', name: 'CX23', priceMonthly: 4.51 }]),
  } as any;
  const pricingService = {
    calculate: jest.fn().mockReturnValue({ totalPrice: 10 }),
  } as unknown as PricingService;
  const taxCalculationService = {
    computeLines: jest.fn().mockReturnValue({
      subtotalNet: 10,
      taxTotal: 1.9,
      totalGross: 11.9,
      lines: [
        {
          description: 'Subscription period',
          quantity: 1,
          unitPriceNet: 10,
          taxCategory: 'standard',
          taxRate: 19,
          lineNet: 10,
          lineTax: 1.9,
          lineGross: 11.9,
        },
      ],
    }),
  } as unknown as TaxCalculationApi;
  const invoiceTaxContextService = {
    resolveForUser: jest.fn().mockResolvedValue({
      treatment: { taxMode: 'domestic_vat', taxCountryCode: 'DE', chargeVat: true },
      forceChargeNonEuIssuerEuB2b: false,
    }),
  } as never;
  const withdrawalPolicyService = new WithdrawalPolicyService();
  const withdrawalRefundService = {
    applyProvisionedWithdrawalRefund: jest.fn(),
    estimateRefundGross: jest.fn(),
  } as unknown as WithdrawalRefundService;
  const backordersRepository = {
    cancelPendingForUserPlan: jest.fn(),
  } as unknown as BackordersRepository;
  const promotionRedemptionService = {
    redeem: jest.fn(),
  };
  const billingNotificationPublisher = {
    publishInvoice: jest.fn(),
    publishPayment: jest.fn(),
    publishSubscription: jest.fn(),
    publishSubscriptionProvisioned: jest.fn(),
    publishSubscriptionProvisionFailed: jest.fn(),
    publish: jest.fn(),
  };
  const billingEmailPublisher = {
    publishPaymentSucceeded: jest.fn(),
    publishPaymentFailed: jest.fn(),
    publishSubscriptionCanceled: jest.fn(),
    publishSubscriptionCancelScheduled: jest.fn(),
    publishSubscriptionResumed: jest.fn(),
    publishSubscriptionCreated: jest.fn(),
    publishSubscriptionWithdrawn: jest.fn(),
  };
  const customerTrustScoreService = {
    triggerRecomputeForUser: jest.fn(),
  };
  const subscriptionPeriodChargeService = {
    recordOpenPositionForPeriod: jest.fn(),
    processDueBilling: jest.fn(),
  };
  const addonService = {
    resolveOrderAddonSelection: jest.fn().mockResolvedValue({ compatible: [], incompatible: [] }),
    assertAddonIdsForOrder: jest.fn().mockResolvedValue([]),
    providerSupportsAddons: jest.fn().mockReturnValue(true),
    orderProviderSupportsAddons: jest.fn().mockResolvedValue(true),
  };
  const addonLifecycleService = {
    createPendingSubscriptionAddons: jest.fn().mockResolvedValue([]),
    listForSubscription: jest.fn().mockResolvedValue([]),
    collectScripts: jest.fn().mockReturnValue([]),
    collectInterpolatedScripts: jest.fn().mockReturnValue([]),
    appendScriptsToUserData: jest.fn((userData: string) => userData),
    activateAfterProvisioning: jest.fn().mockResolvedValue(undefined),
    teardownForSubscription: jest.fn(),
  };
  const sshExecutor = {
    waitUntilReachable: jest.fn().mockResolvedValue(undefined),
    exec: jest.fn().mockResolvedValue({ stdout: '', stderr: '', code: 0 }),
  };
  const scriptDispatchService = {
    buildUserData: jest.fn().mockReturnValue('mock-user-data'),
  };
  const providerRegistry = { getProvider: jest.fn().mockReturnValue(undefined) } as never;
  const subscriptionOrderPreparationService = new SubscriptionOrderPreparationService(
    customerProfilesService,
    plansRepository,
    typesRepository,
    addonService as never,
    availabilityService,
    scriptService,
    providerServerTypesService,
    pricingService,
    taxCalculationService,
    invoiceTaxContextService,
    providerCatalogDispatchService,
    providerRegistry,
    new AddonChildrenService(
      { findByIds: jest.fn().mockResolvedValue([]), findByKey: jest.fn().mockResolvedValue(null) } as never,
      {
        findById: jest.fn().mockResolvedValue(null),
        findByModuleKey: jest.fn().mockResolvedValue([]),
        findIntegrated: jest.fn().mockResolvedValue([]),
      } as never,
      new AddonModuleRegistryService(),
      new ScriptModuleRegistryService(),
      new IntegratedStackRegistryService(),
    ),
    new PlanInfrastructurePriceService(
      { findOne: jest.fn(async () => null) } as never,
      providerServerTypesService,
      {} as never,
    ),
  );
  const scriptDeliveryService = {
    prepareUserData: jest.fn(async ({ userData }: { userData: string }) => userData),
    wipeForItem: jest.fn().mockResolvedValue(undefined),
  };
  const service = new SubscriptionService(
    plansRepository,
    typesRepository,
    subscriptionsRepository,
    subscriptionNumberSequencesRepository as never,
    itemsRepository,
    scheduleService,
    cancellationPolicyService,
    backorderService,
    availabilityService,
    provisioningService,
    providerCatalogDispatchService,
    hostnameReservationService,
    serviceHostnameDnsService,
    customerProfilesService,
    scriptService,
    addonService as never,
    addonLifecycleService as never,
    providerServerTypesService,
    pricingService,
    taxCalculationService,
    invoiceTaxContextService,
    withdrawalPolicyService,
    withdrawalRefundService,
    backordersRepository,
    promotionRedemptionService as never,
    billingNotificationPublisher as never,
    billingEmailPublisher as never,
    customerTrustScoreService as never,
    subscriptionPeriodChargeService as never,
    sshExecutor as never,
    { buildSubscriptionMeterSummaries: jest.fn().mockResolvedValue([]) } as never,
    { scheduleUpsert: jest.fn(), scheduleDelete: jest.fn() } as never,
    scriptDispatchService as never,
    providerRegistry,
    subscriptionOrderPreparationService,
    undefined,
    undefined,
    undefined,
    scriptDeliveryService as never,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    (normalizeProvisioningService as jest.Mock).mockImplementation((service?: string) => {
      if (service === 'agenstra-manager' || service === 'custom') {
        return service;
      }

      return 'agenstra-controller';
    });
    (customerProfilesService.getByUserId as jest.Mock).mockResolvedValue(completeProfile);
    (customerProfilesService.isProfileComplete as jest.Mock).mockReturnValue(true);
    // createSubscription reloads after insert so the returned entity is fully hydrated.
    (subscriptionsRepository.findByIdOrThrow as jest.Mock).mockResolvedValue({
      id: 'sub-1',
      number: 'SUB-000087',
      numberScope: '__shared__',
      userId: 'user-1',
      planId: 'plan-1',
      status: SubscriptionStatus.ACTIVE,
    });
    (validateConfigSchema as jest.Mock).mockReturnValue([]);
    scriptDispatchService.buildUserData.mockReturnValue('mock-user-data');
    hostnameReservationService.reserveHostname.mockResolvedValue('awesome-armadillo-abc12');
    provisioningService.getServerInfo.mockResolvedValue({ publicIp: '1.2.3.4' });
    provisioningService.ensurePublicIpForDns.mockImplementation(
      async (_provider: string, _serverId: string, initial?: { publicIp?: string } | null) => {
        if (initial?.publicIp) {
          return initial.publicIp;
        }

        const info = await provisioningService.getServerInfo(_provider, _serverId);

        return info?.publicIp || undefined;
      },
    );
    sshExecutor.waitUntilReachable.mockResolvedValue(undefined);
    sshExecutor.exec.mockResolvedValue({ stdout: '', stderr: '', code: 0 });
  });

  // Provisioning is deferred to a job: after createSubscription records a pending item, this
  // helper feeds the stored config snapshot back through the provisioning routine, matching
  // what the provisioning coordinator/unit jobs do at runtime.
  async function provisionCreatedItem(opts: { provider: string; autoBackorder?: boolean } = { provider: 'hetzner' }) {
    const createCalls = (itemsRepository.create as jest.Mock).mock.calls;
    const configSnapshot = createCalls.at(-1)?.[0]?.configSnapshot ?? {};

    (itemsRepository.findByIdWithRelations as jest.Mock).mockResolvedValue({
      id: 'item-1',
      serviceTypeId: 'stype-1',
      provisioningStatus: 'pending',
      providerReference: undefined,
      configSnapshot,
      subscription: {
        id: 'sub-1',
        userId: 'user-1',
        planId: 'plan-1',
        status: SubscriptionStatus.ACTIVE,
        autoBackorder: opts.autoBackorder ?? false,
      },
      serviceType: { id: 'stype-1', provider: opts.provider },
    });

    await service.provisionSubscriptionItem('item-1');
  }

  it('creates subscription with schedule', async () => {
    plansRepository.findByIdOrThrow = jest.fn().mockResolvedValue({
      isActive: true,
      id: 'plan-1',
      serviceTypeId: 'stype-1',
      billingIntervalType: BillingIntervalType.DAY,
      billingIntervalValue: 1,
      billingDayOfMonth: undefined,
      providerConfigDefaults: controllerProvisioningDefaults,
    });
    typesRepository.findByIdOrThrow = jest.fn().mockResolvedValue({
      id: 'stype-1',
      provider: 'hetzner',
      configSchema: { required: ['region'] },
    });
    subscriptionsRepository.create = jest.fn().mockResolvedValue({
      id: 'sub-1',
      userId: 'user-1',
      planId: 'plan-1',
      status: SubscriptionStatus.ACTIVE,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    itemsRepository.create = jest.fn().mockResolvedValue({ id: 'item-1' });
    itemsRepository.updateProviderReference = jest.fn();
    itemsRepository.updateProvisioningStatus = jest.fn();
    (availabilityService.checkAvailability as jest.Mock).mockResolvedValue({ isAvailable: true });
    (provisioningService.provision as jest.Mock).mockResolvedValue({ serverId: 'srv-1' });

    const result = await service.createSubscription('user-1', 'plan-1', { region: 'fsn1' });

    expect(result.id).toBe('sub-1');
    expect(result.number).toBe('SUB-000087');
    expect(subscriptionsRepository.findByIdOrThrow).toHaveBeenCalledWith('sub-1');
    expect(subscriptionNumberSequencesRepository.nextSubscriptionNumber).toHaveBeenCalled();
    expect(subscriptionsRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({ number: 'SUB-000087', numberScope: '__shared__' }),
    );
    expect(itemsRepository.create).toHaveBeenCalled();
    // Provisioning is deferred to the job, not run inline by createSubscription.
    expect(provisioningService.provision).not.toHaveBeenCalled();

    await provisionCreatedItem();

    expect(provisioningService.provision).toHaveBeenCalled();
    expect(itemsRepository.updateProviderReference).toHaveBeenCalledWith('item-1', 'srv-1');
  });

  it('stores the server info snapshot (public IP) while provisioning, before add-ons activate', async () => {
    subscriptionsRepository.create = jest.fn().mockResolvedValue({
      id: 'sub-1',
      userId: 'user-1',
      planId: 'plan-1',
      status: SubscriptionStatus.ACTIVE,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    itemsRepository.create = jest.fn().mockResolvedValue({ id: 'item-1' });
    itemsRepository.updateProviderReference = jest.fn();
    itemsRepository.updateProvisioningStatus = jest.fn();
    itemsRepository.updateServerInfoSnapshot = jest.fn();
    (availabilityService.checkAvailability as jest.Mock).mockResolvedValue({ isAvailable: true });
    (provisioningService.provision as jest.Mock).mockResolvedValue({ serverId: 'srv-1' });
    (provisioningService.getServerInfo as jest.Mock).mockResolvedValue({
      serverId: 'srv-1',
      name: 'swift-otter',
      publicIp: '203.0.113.7',
      status: 'running',
      metadata: { location: 'nbg1' },
    });

    await service.createSubscription('user-1', 'plan-1', { region: 'fsn1' });
    await provisionCreatedItem();

    expect(itemsRepository.updateServerInfoSnapshot).toHaveBeenCalledWith(
      'item-1',
      expect.objectContaining({ serverId: 'srv-1', publicIp: '203.0.113.7', status: 'running' }),
    );
  });

  it('orders in the customer billing currency with frozen currency pricing (EUR orders unchanged)', async () => {
    plansRepository.findByIdOrThrow = jest.fn().mockResolvedValue({
      isActive: true,
      id: 'plan-billing',
      serviceTypeId: null,
      basePrice: '10',
      billingIntervalType: BillingIntervalType.MONTH,
      billingIntervalValue: 1,
      billingDayOfMonth: undefined,
    });
    subscriptionsRepository.create = jest
      .fn()
      .mockResolvedValue({ id: 'sub-1', userId: 'user-1', planId: 'plan-billing' });
    itemsRepository.create = jest.fn().mockResolvedValue({ id: 'item-1' });
    itemsRepository.updateProvisioningStatus = jest.fn();

    await service.createSubscription('user-1', 'plan-billing');

    expect((subscriptionsRepository.create as jest.Mock).mock.calls[0][0]).not.toHaveProperty('currency');
    expect(itemsRepository.create).toHaveBeenCalledWith(expect.objectContaining({ configSnapshot: {} }));

    const snapshot = { currency: 'USD', source: 'derived', rate: 1.1, rateDate: '2026-12-01' };
    const prepareOrderConfig = jest
      .fn()
      .mockResolvedValue({ configSnapshot: { billingCurrencyPricing: snapshot }, snapshot });
    const withCurrency = service as unknown as Record<string, unknown>;

    withCurrency['customerCurrencyService'] = { resolve: jest.fn().mockResolvedValue('USD') };
    withCurrency['subscriptionCurrencyPricing'] = { prepareOrderConfig };

    try {
      (subscriptionsRepository.create as jest.Mock).mockClear();
      (itemsRepository.create as jest.Mock).mockClear();

      await service.createSubscription('user-1', 'plan-billing');

      expect(prepareOrderConfig).toHaveBeenCalledWith(
        expect.objectContaining({ currency: 'USD', configSnapshot: {}, addons: [], fixedPeriodNet: undefined }),
      );
      expect(subscriptionsRepository.create).toHaveBeenCalledWith(expect.objectContaining({ currency: 'USD' }));
      expect(itemsRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({ configSnapshot: { billingCurrencyPricing: snapshot } }),
      );
    } finally {
      delete withCurrency['customerCurrencyService'];
      delete withCurrency['subscriptionCurrencyPricing'];
    }
  });

  it('uses plan providerConfigDefaults when requestedConfig is not provided', async () => {
    (validateConfigSchema as jest.Mock).mockReturnValue([]);

    plansRepository.findByIdOrThrow = jest.fn().mockResolvedValue({
      isActive: true,
      id: 'plan-1',
      serviceTypeId: 'stype-1',
      billingIntervalType: BillingIntervalType.DAY,
      billingIntervalValue: 1,
      billingDayOfMonth: undefined,
      providerConfigDefaults: {
        ...controllerProvisioningDefaults,
        region: 'fsn1',
        serverType: 'cx23',
        authenticationMethod: 'api-key',
        backendEnv: { FOO: 'bar' },
        frontendEnv: { BAR: 'baz' },
      },
    });
    typesRepository.findByIdOrThrow = jest.fn().mockResolvedValue({
      id: 'stype-1',
      provider: 'hetzner',
      configSchema: {},
    });
    subscriptionsRepository.create = jest.fn().mockResolvedValue({
      id: 'sub-1',
      userId: 'user-1',
      planId: 'plan-1',
      status: SubscriptionStatus.ACTIVE,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    itemsRepository.create = jest.fn().mockResolvedValue({ id: 'item-1' });
    (availabilityService.checkAvailability as jest.Mock).mockResolvedValue({ isAvailable: true });
    (provisioningService.provision as jest.Mock).mockResolvedValue({ serverId: 'srv-1' });

    const result = await service.createSubscription('user-1', 'plan-1');

    expect(result.id).toBe('sub-1');
    expect(availabilityService.checkAvailability).toHaveBeenCalledWith('hetzner', 'fsn1', 'cx23', {});

    await provisionCreatedItem();

    expect(hostnameReservationService.reserveHostname).toHaveBeenCalledWith('item-1');
    expect(provisioningService.provision).toHaveBeenCalledWith(
      'hetzner',
      {
        onServerId: expect.any(Function),
        name: 'awesome-armadillo-abc12',
        serverType: 'cx23',
        location: 'fsn1',
        firewallId: undefined,
        userData: 'mock-user-data',
        sshPublicKey: expect.stringMatching(/^ssh-ed25519 /),
      },
      expect.objectContaining({ apiToken: 'test-token' }),
    );
    // The provider-side key is the same key the user data installs (and the customer can reveal).
    const provisionConfig = (provisioningService.provision as jest.Mock).mock.calls[0][1];

    // Known before the server is ready: an interrupted run must not leave a server nobody deletes.
    await provisionConfig.onServerId('srv-early');
    expect(itemsRepository.updateProviderReference).toHaveBeenCalledWith('item-1', 'srv-early');

    const userDataParams = (scriptDispatchService.buildUserData as jest.Mock).mock.calls[0][0];

    expect(provisionConfig.sshPublicKey).toBe(userDataParams.effectiveConfig.sshPublicKey);
    expect(serviceHostnameDnsService.createHostnameRecord).toHaveBeenCalledWith(
      expect.any(String),
      'awesome-armadillo-abc12',
      '1.2.3.4',
      dnsTarget,
    );
    expect(itemsRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        subscriptionId: 'sub-1',
        serviceTypeId: 'stype-1',
        configSnapshot: expect.objectContaining({
          region: 'fsn1',
          serverType: 'cx23',
          authenticationMethod: 'api-key',
          backendEnv: { FOO: 'bar' },
          frontendEnv: { BAR: 'baz' },
        }),
      }),
    );
    expect(itemsRepository.updateSshPrivateKey).toHaveBeenCalledWith('item-1', expect.any(String));
    expect((itemsRepository.updateSshPrivateKey as jest.Mock).mock.calls[0][1].length).toBeGreaterThan(0);
    expect(scriptDispatchService.buildUserData).toHaveBeenCalledWith(
      expect.objectContaining({
        service: 'agenstra-controller',
        hostname: 'awesome-armadillo-abc12',
        baseDomain: 'spirde.com',
        effectiveConfig: expect.objectContaining({
          region: 'fsn1',
          serverType: 'cx23',
          authenticationMethod: 'api-key',
          sshPublicKey: expect.any(String),
        }),
      }),
    );
  });

  it('calls manager cloud-init builder when service is manager', async () => {
    plansRepository.findByIdOrThrow = jest.fn().mockResolvedValue({
      isActive: true,
      id: 'plan-1',
      serviceTypeId: 'stype-1',
      billingIntervalType: BillingIntervalType.DAY,
      billingIntervalValue: 1,
      billingDayOfMonth: undefined,
      providerConfigDefaults: {
        provisioningOptions: [{ type: 'integrated', service: 'agenstra-manager' }],
      },
    });
    typesRepository.findByIdOrThrow = jest.fn().mockResolvedValue({
      id: 'stype-1',
      provider: 'hetzner',
      configSchema: { required: ['region'] },
    });
    subscriptionsRepository.create = jest.fn().mockResolvedValue({
      id: 'sub-1',
      userId: 'user-1',
      planId: 'plan-1',
      status: SubscriptionStatus.ACTIVE,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    itemsRepository.create = jest.fn().mockResolvedValue({ id: 'item-1' });
    (availabilityService.checkAvailability as jest.Mock).mockResolvedValue({ isAvailable: true });
    (provisioningService.provision as jest.Mock).mockResolvedValue({ serverId: 'srv-1' });

    await service.createSubscription('user-1', 'plan-1', { region: 'fsn1', service: 'agenstra-manager' });
    await provisionCreatedItem();

    expect(itemsRepository.updateSshPrivateKey).toHaveBeenCalledWith('item-1', expect.any(String));
    expect(scriptDispatchService.buildUserData).toHaveBeenCalledWith(
      expect.objectContaining({
        service: 'agenstra-manager',
        hostname: 'awesome-armadillo-abc12',
        effectiveConfig: expect.objectContaining({
          region: 'fsn1',
          service: 'agenstra-manager',
          sshPublicKey: expect.any(String),
        }),
      }),
    );
    expect(provisioningService.provision).toHaveBeenCalledWith(
      'hetzner',
      expect.objectContaining({ userData: 'mock-user-data' }),
      expect.objectContaining({ apiToken: 'test-token' }),
    );
  });

  it('provisions a bare server without script when the plan has no provisioning process', async () => {
    plansRepository.findByIdOrThrow = jest.fn().mockResolvedValue({
      isActive: true,
      id: 'plan-1',
      serviceTypeId: 'stype-1',
      billingIntervalType: BillingIntervalType.DAY,
      billingIntervalValue: 1,
      providerConfigDefaults: {
        provisioningOptions: [{ type: 'none' }],
        service: 'none',
        region: 'fsn1',
        serverType: 'cx23',
      },
    });
    typesRepository.findByIdOrThrow = jest.fn().mockResolvedValue({
      id: 'stype-1',
      provider: 'hetzner',
      configSchema: { required: ['region'] },
    });
    subscriptionsRepository.create = jest.fn().mockResolvedValue({
      id: 'sub-1',
      userId: 'user-1',
      planId: 'plan-1',
      status: SubscriptionStatus.ACTIVE,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    itemsRepository.create = jest.fn().mockResolvedValue({ id: 'item-1' });
    (availabilityService.checkAvailability as jest.Mock).mockResolvedValue({ isAvailable: true });
    (provisioningService.provision as jest.Mock).mockResolvedValue({ serverId: 'srv-1' });

    // A customer trying to steer the plan to an integrated stack or custom template is ignored.
    await service.createSubscription('user-1', 'plan-1', {
      service: 'agenstra-controller',
      scriptId: 'cfg-evil',
    });
    await provisionCreatedItem();

    expect(itemsRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        configSnapshot: expect.objectContaining({ service: 'none' }),
      }),
    );
    expect(itemsRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        configSnapshot: expect.not.objectContaining({ scriptId: expect.anything() }),
      }),
    );
    expect(scriptService.findByIdForProvisioning).not.toHaveBeenCalled();
    expect(itemsRepository.updateSshPrivateKey).toHaveBeenCalledWith('item-1', expect.any(String));
    expect(scriptDispatchService.buildUserData).toHaveBeenCalledWith(
      expect.objectContaining({
        service: 'none',
        customTemplate: undefined,
        effectiveConfig: expect.objectContaining({ service: 'none', sshPublicKey: expect.any(String) }),
      }),
    );
    expect(provisioningService.provision).toHaveBeenCalledWith(
      'hetzner',
      expect.objectContaining({ userData: 'mock-user-data', serverType: 'cx23', location: 'fsn1' }),
      expect.objectContaining({ apiToken: 'test-token' }),
    );
  });

  it('rejects a no-provisioning order on plans that do not offer it', async () => {
    plansRepository.findByIdOrThrow = jest.fn().mockResolvedValue({
      isActive: true,
      id: 'plan-1',
      serviceTypeId: 'stype-1',
      billingIntervalType: BillingIntervalType.DAY,
      billingIntervalValue: 1,
      providerConfigDefaults: {
        provisioningOptions: [
          { type: 'integrated', service: 'agenstra-controller' },
          { type: 'integrated', service: 'agenstra-manager' },
        ],
        region: 'fsn1',
      },
    });
    typesRepository.findByIdOrThrow = jest.fn().mockResolvedValue({
      id: 'stype-1',
      provider: 'hetzner',
      configSchema: { required: ['region'] },
    });

    await expect(
      service.createSubscription('user-1', 'plan-1', { provisioningOptionKey: 'none', service: 'none' }),
    ).rejects.toThrow('Provisioning option is not available for this plan');
    expect(itemsRepository.create).not.toHaveBeenCalled();
  });

  it('resolves custom script and env when service is custom', async () => {
    const customTemplate = { id: 'cfg-1', isActive: true };

    (scriptService.findByIdForProvisioning as jest.Mock).mockResolvedValue(customTemplate);
    (scriptService.resolveEnvironmentVariables as jest.Mock).mockReturnValue({ API_KEY: 'resolved' });
    plansRepository.findByIdOrThrow = jest.fn().mockResolvedValue({
      isActive: true,
      id: 'plan-1',
      serviceTypeId: 'stype-1',
      billingIntervalType: BillingIntervalType.DAY,
      billingIntervalValue: 1,
      providerConfigDefaults: {
        provisioningOptions: [{ type: 'custom', scriptId: 'cfg-1' }],
        region: 'fsn1',
        serverType: 'cx23',
      },
    });
    typesRepository.findByIdOrThrow = jest.fn().mockResolvedValue({
      id: 'stype-1',
      provider: 'hetzner',
      configSchema: { required: ['region'] },
    });
    subscriptionsRepository.create = jest.fn().mockResolvedValue({
      id: 'sub-1',
      userId: 'user-1',
      planId: 'plan-1',
      status: SubscriptionStatus.ACTIVE,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    itemsRepository.create = jest.fn().mockResolvedValue({ id: 'item-1' });
    (availabilityService.checkAvailability as jest.Mock).mockResolvedValue({ isAvailable: true });
    (provisioningService.provision as jest.Mock).mockResolvedValue({ serverId: 'srv-1' });

    await service.createSubscription('user-1', 'plan-1', { env: { API_KEY: 'customer' } });
    await provisionCreatedItem();

    expect(scriptService.findByIdForProvisioning).toHaveBeenCalledWith('cfg-1');
    expect(scriptService.resolveEnvironmentVariables).toHaveBeenCalled();
    expect(scriptDispatchService.buildUserData).toHaveBeenCalledWith(
      expect.objectContaining({
        service: 'custom',
        customTemplate,
        resolvedCustomEnv: { API_KEY: 'resolved' },
      }),
    );
  });

  it('resolves custom config from provisioningOptionKey when plan offers multiple options', async () => {
    const customTemplate = { id: 'cfg-2', isActive: true };

    (scriptService.findByIdForProvisioning as jest.Mock).mockResolvedValue(customTemplate);
    (scriptService.resolveEnvironmentVariables as jest.Mock).mockReturnValue({ API_KEY: 'resolved' });
    plansRepository.findByIdOrThrow = jest.fn().mockResolvedValue({
      isActive: true,
      id: 'plan-1',
      serviceTypeId: 'stype-1',
      billingIntervalType: BillingIntervalType.DAY,
      billingIntervalValue: 1,
      providerConfigDefaults: {
        region: 'fsn1',
        serverType: 'cx23',
        provisioningOptions: [
          { type: 'integrated', service: 'agenstra-controller' },
          { type: 'custom', scriptId: 'cfg-2' },
        ],
      },
    });
    typesRepository.findByIdOrThrow = jest.fn().mockResolvedValue({
      id: 'stype-1',
      provider: 'hetzner',
      configSchema: { required: ['region'] },
    });
    subscriptionsRepository.create = jest.fn().mockResolvedValue({
      id: 'sub-1',
      userId: 'user-1',
      planId: 'plan-1',
      status: SubscriptionStatus.ACTIVE,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    itemsRepository.create = jest.fn().mockResolvedValue({ id: 'item-1' });
    (availabilityService.checkAvailability as jest.Mock).mockResolvedValue({ isAvailable: true });
    (provisioningService.provision as jest.Mock).mockResolvedValue({ serverId: 'srv-1' });

    await service.createSubscription('user-1', 'plan-1', {
      provisioningOptionKey: 'custom:cfg-2',
      env: { API_KEY: 'customer' },
    });

    expect(scriptService.findByIdForProvisioning).toHaveBeenCalledWith('cfg-2');
  });

  it('orders legacy manager-only plans using requested service without provisioningOptionKey', async () => {
    plansRepository.findByIdOrThrow = jest.fn().mockResolvedValue({
      isActive: true,
      id: 'plan-1',
      serviceTypeId: 'stype-1',
      billingIntervalType: BillingIntervalType.DAY,
      billingIntervalValue: 1,
      providerConfigDefaults: { service: 'agenstra-manager', region: 'fsn1', serverType: 'cx23' },
    });
    typesRepository.findByIdOrThrow = jest.fn().mockResolvedValue({
      id: 'stype-1',
      provider: 'hetzner',
      configSchema: { required: ['region'] },
    });
    subscriptionsRepository.create = jest.fn().mockResolvedValue({
      id: 'sub-1',
      userId: 'user-1',
      planId: 'plan-1',
      status: SubscriptionStatus.ACTIVE,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    itemsRepository.create = jest.fn().mockResolvedValue({ id: 'item-1' });
    (availabilityService.checkAvailability as jest.Mock).mockResolvedValue({ isAvailable: true });
    (provisioningService.provision as jest.Mock).mockResolvedValue({ serverId: 'srv-1' });

    await service.createSubscription('user-1', 'plan-1', { service: 'agenstra-manager', region: 'fsn1' });
    await provisionCreatedItem();

    expect(scriptDispatchService.buildUserData).toHaveBeenCalledWith(
      expect.objectContaining({ service: 'agenstra-manager' }),
    );
  });

  it('rejects invalid provisioning selections', async () => {
    plansRepository.findByIdOrThrow = jest.fn().mockResolvedValue({
      isActive: true,
      id: 'plan-1',
      serviceTypeId: 'stype-1',
      billingIntervalType: BillingIntervalType.DAY,
      billingIntervalValue: 1,
      providerConfigDefaults: {
        provisioningOptions: [
          { type: 'integrated', service: 'agenstra-controller' },
          { type: 'custom', scriptId: 'cfg-1' },
        ],
      },
    });
    typesRepository.findByIdOrThrow = jest.fn().mockResolvedValue({
      id: 'stype-1',
      provider: 'hetzner',
      configSchema: {},
    });

    await expect(service.createSubscription('user-1', 'plan-1', {})).rejects.toThrow(BadRequestException);
    await expect(service.createSubscription('user-1', 'plan-1', {})).rejects.toThrow(
      'provisioningOptionKey is required when the plan offers multiple provisioning options',
    );
  });

  it('creates backorder when availability fails and autoBackorder is enabled', async () => {
    plansRepository.findByIdOrThrow = jest.fn().mockResolvedValue({
      isActive: true,
      id: 'plan-1',
      serviceTypeId: 'stype-1',
      billingIntervalType: BillingIntervalType.DAY,
      billingIntervalValue: 1,
      allowCustomerServerTypeSelection: true,
      allowedServerTypes: ['cx11', 'cpx11'],
      allowCustomerLocationSelection: true,
      providerConfigDefaults: { ...controllerProvisioningDefaults, serverType: 'cx11' },
    });
    typesRepository.findByIdOrThrow = jest.fn().mockResolvedValue({
      id: 'stype-1',
      provider: 'hetzner',
      configSchema: {},
      providerDefaults: {},
    });
    (providerServerTypesService.getServerTypes as jest.Mock).mockResolvedValue([
      { id: 'cx11', priceMonthly: 4.15 },
      { id: 'cpx11', priceMonthly: 6.49 },
    ]);
    (availabilityService.checkAvailability as jest.Mock).mockResolvedValue({
      isAvailable: false,
      reason: 'Out of stock',
      alternatives: { region: 'nbg1' },
    });

    await expect(
      service.createSubscription('user-1', 'plan-1', { region: 'fsn1', serverType: 'cpx11' }, true),
    ).rejects.toThrow(BadRequestException);
    expect(backorderService.create).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user-1',
        planId: 'plan-1',
        providerErrors: { reason: 'Out of stock' },
        requestedConfigSnapshot: expect.objectContaining({
          region: 'fsn1',
          serverType: 'cpx11',
          billingBasePrice: 6.49,
        }),
      }),
    );
  });

  it('does not create a backorder when the order is provisioned successfully with autoBackorder enabled', async () => {
    (validateConfigSchema as jest.Mock).mockReturnValue([]);

    plansRepository.findByIdOrThrow = jest.fn().mockResolvedValue({
      isActive: true,
      id: 'plan-1',
      serviceTypeId: 'stype-1',
      billingIntervalType: BillingIntervalType.DAY,
      billingIntervalValue: 1,
      billingDayOfMonth: undefined,
      providerConfigDefaults: controllerProvisioningDefaults,
    });
    typesRepository.findByIdOrThrow = jest.fn().mockResolvedValue({
      id: 'stype-1',
      provider: 'hetzner',
      configSchema: { required: ['region'] },
    });
    subscriptionsRepository.create = jest.fn().mockResolvedValue({
      id: 'sub-1',
      userId: 'user-1',
      planId: 'plan-1',
      status: SubscriptionStatus.ACTIVE,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    itemsRepository.create = jest.fn().mockResolvedValue({ id: 'item-1' });
    itemsRepository.updateProviderReference = jest.fn();
    itemsRepository.updateProvisioningStatus = jest.fn();
    (availabilityService.checkAvailability as jest.Mock).mockResolvedValue({ isAvailable: true });
    (provisioningService.provision as jest.Mock).mockResolvedValue({ serverId: 'srv-1' });

    await service.createSubscription('user-1', 'plan-1', { region: 'fsn1' }, true);

    expect(subscriptionsRepository.create).toHaveBeenCalledWith(expect.objectContaining({ autoBackorder: true }));

    await provisionCreatedItem({ provider: 'hetzner', autoBackorder: true });

    expect(backorderService.create).not.toHaveBeenCalled();
  });

  it('rolls back the subscription and item when provisioning fails and no server was created', async () => {
    plansRepository.findByIdOrThrow = jest.fn().mockResolvedValue({
      isActive: true,
      id: 'plan-1',
      serviceTypeId: 'stype-1',
      billingIntervalType: BillingIntervalType.DAY,
      billingIntervalValue: 1,
      billingDayOfMonth: undefined,
      providerConfigDefaults: controllerProvisioningDefaults,
    });
    typesRepository.findByIdOrThrow = jest.fn().mockResolvedValue({
      id: 'stype-1',
      provider: 'hetzner',
      configSchema: { required: ['region'] },
    });
    subscriptionsRepository.create = jest.fn().mockResolvedValue({ id: 'sub-1', userId: 'user-1', planId: 'plan-1' });
    itemsRepository.create = jest.fn().mockResolvedValue({ id: 'item-1' });
    (availabilityService.checkAvailability as jest.Mock).mockResolvedValue({ isAvailable: true });
    (provisioningService.provision as jest.Mock).mockRejectedValue(new Error('provider exploded'));

    await service.createSubscription('user-1', 'plan-1', { region: 'fsn1' }, true);
    await provisionCreatedItem({ provider: 'hetzner', autoBackorder: true });

    expect(itemsRepository.delete).toHaveBeenCalledWith('item-1');
    expect(subscriptionsRepository.delete).toHaveBeenCalledWith('sub-1');
    expect(itemsRepository.updateProvisioningStatus).not.toHaveBeenCalledWith('item-1', 'failed');
    expect(backorderService.create).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user-1',
        planId: 'plan-1',
        providerErrors: { reason: 'provider exploded' },
      }),
    );
  });

  it('hands the user data with addon scripts to the cloud-init delivery and provisions its result', async () => {
    plansRepository.findByIdOrThrow = jest.fn().mockResolvedValue({
      isActive: true,
      id: 'plan-1',
      serviceTypeId: 'stype-1',
      billingIntervalType: BillingIntervalType.DAY,
      billingIntervalValue: 1,
      billingDayOfMonth: undefined,
      providerConfigDefaults: controllerProvisioningDefaults,
    });
    typesRepository.findByIdOrThrow = jest.fn().mockResolvedValue({
      id: 'stype-1',
      provider: 'hetzner',
      configSchema: { required: ['region'] },
    });
    subscriptionsRepository.create = jest.fn().mockResolvedValue({ id: 'sub-1', userId: 'user-1', planId: 'plan-1' });
    itemsRepository.create = jest.fn().mockResolvedValue({ id: 'item-1' });
    itemsRepository.updateProviderReference = jest.fn();
    itemsRepository.updateProvisioningStatus = jest.fn();
    (availabilityService.checkAvailability as jest.Mock).mockResolvedValue({ isAvailable: true });
    (provisioningService.provision as jest.Mock).mockResolvedValue({ serverId: 'srv-1' });
    addonLifecycleService.appendScriptsToUserData.mockImplementationOnce((userData: string) => `${userData}+addons`);
    scriptDeliveryService.prepareUserData.mockResolvedValueOnce('stub-user-data');

    await service.createSubscription('user-1', 'plan-1', { region: 'fsn1' }, true);
    await provisionCreatedItem({ provider: 'hetzner', autoBackorder: true });

    expect(scriptDeliveryService.prepareUserData).toHaveBeenCalledWith({
      provider: 'hetzner',
      subscriptionItemId: 'item-1',
      userData: 'mock-user-data+addons',
    });
    expect(provisioningService.provision).toHaveBeenCalledWith(
      'hetzner',
      expect.objectContaining({ userData: 'stub-user-data' }),
      expect.objectContaining({ apiToken: 'test-token' }),
    );
    expect(scriptDeliveryService.wipeForItem).not.toHaveBeenCalled();
  });

  it('wipes the cloud-init payload when provisioning fails before a server exists', async () => {
    plansRepository.findByIdOrThrow = jest.fn().mockResolvedValue({
      isActive: true,
      id: 'plan-1',
      serviceTypeId: 'stype-1',
      billingIntervalType: BillingIntervalType.DAY,
      billingIntervalValue: 1,
      billingDayOfMonth: undefined,
      providerConfigDefaults: controllerProvisioningDefaults,
    });
    typesRepository.findByIdOrThrow = jest.fn().mockResolvedValue({
      id: 'stype-1',
      provider: 'hetzner',
      configSchema: { required: ['region'] },
    });
    subscriptionsRepository.create = jest.fn().mockResolvedValue({ id: 'sub-1', userId: 'user-1', planId: 'plan-1' });
    itemsRepository.create = jest.fn().mockResolvedValue({ id: 'item-1' });
    (availabilityService.checkAvailability as jest.Mock).mockResolvedValue({ isAvailable: true });
    (provisioningService.provision as jest.Mock).mockRejectedValue(new Error('provider exploded'));

    await service.createSubscription('user-1', 'plan-1', { region: 'fsn1' }, false);
    await provisionCreatedItem({ provider: 'hetzner' });

    expect(scriptDeliveryService.wipeForItem).toHaveBeenCalledWith('item-1');
    expect(itemsRepository.delete).toHaveBeenCalledWith('item-1');
  });

  it('keeps the records and does not backorder when a server was created before the failure', async () => {
    plansRepository.findByIdOrThrow = jest.fn().mockResolvedValue({
      isActive: true,
      id: 'plan-1',
      serviceTypeId: 'stype-1',
      billingIntervalType: BillingIntervalType.DAY,
      billingIntervalValue: 1,
      billingDayOfMonth: undefined,
      providerConfigDefaults: controllerProvisioningDefaults,
    });
    typesRepository.findByIdOrThrow = jest.fn().mockResolvedValue({
      id: 'stype-1',
      provider: 'hetzner',
      configSchema: { required: ['region'] },
    });
    subscriptionsRepository.create = jest.fn().mockResolvedValue({ id: 'sub-1', userId: 'user-1', planId: 'plan-1' });
    itemsRepository.create = jest.fn().mockResolvedValue({ id: 'item-1' });
    itemsRepository.updateProviderReference = jest.fn();
    itemsRepository.updateProvisioningStatus = jest.fn();
    (availabilityService.checkAvailability as jest.Mock).mockResolvedValue({ isAvailable: true });
    (provisioningService.provision as jest.Mock).mockResolvedValue({ serverId: 'srv-1' });
    (provisioningService.getServerInfo as jest.Mock).mockRejectedValueOnce(new Error('post-provision failure'));

    await service.createSubscription('user-1', 'plan-1', { region: 'fsn1' }, true);
    await provisionCreatedItem({ provider: 'hetzner', autoBackorder: true });

    expect(itemsRepository.updateProvisioningStatus).toHaveBeenCalledWith('item-1', 'failed');
    expect(itemsRepository.delete).not.toHaveBeenCalled();
    expect(subscriptionsRepository.delete).not.toHaveBeenCalled();
    expect(backorderService.create).not.toHaveBeenCalled();
  });

  it('tracks a server the provider could not remove after a failed creation, so it is deleted later', async () => {
    plansRepository.findByIdOrThrow = jest.fn().mockResolvedValue({
      isActive: true,
      id: 'plan-1',
      serviceTypeId: 'stype-1',
      billingIntervalType: BillingIntervalType.DAY,
      billingIntervalValue: 1,
      billingDayOfMonth: undefined,
      providerConfigDefaults: controllerProvisioningDefaults,
    });
    typesRepository.findByIdOrThrow = jest.fn().mockResolvedValue({
      id: 'stype-1',
      provider: 'hetzner',
      configSchema: { required: ['region'] },
    });
    subscriptionsRepository.create = jest.fn().mockResolvedValue({ id: 'sub-1', userId: 'user-1', planId: 'plan-1' });
    itemsRepository.create = jest.fn().mockResolvedValue({ id: 'item-1' });
    itemsRepository.updateProviderReference = jest.fn();
    itemsRepository.updateProvisioningStatus = jest.fn();
    (availabilityService.checkAvailability as jest.Mock).mockResolvedValue({ isAvailable: true });
    (provisioningService.provision as jest.Mock).mockRejectedValueOnce(
      Object.assign(new Error('creation failed'), { leftoverServerId: 'srv-left' }),
    );

    await service.createSubscription('user-1', 'plan-1', { region: 'fsn1' }, true);
    await provisionCreatedItem({ provider: 'hetzner', autoBackorder: true });

    expect(itemsRepository.updateProviderReference).toHaveBeenCalledWith('item-1', 'srv-left');
    expect(itemsRepository.updateProvisioningStatus).toHaveBeenCalledWith('item-1', 'failed');
    expect(itemsRepository.delete).not.toHaveBeenCalled();
    expect(subscriptionsRepository.delete).not.toHaveBeenCalled();
    expect(backorderService.create).not.toHaveBeenCalled();
  });

  it('provisions when provider is digital-ocean', async () => {
    plansRepository.findByIdOrThrow = jest.fn().mockResolvedValue({
      isActive: true,
      id: 'plan-1',
      serviceTypeId: 'stype-1',
      billingIntervalType: BillingIntervalType.DAY,
      billingIntervalValue: 1,
      billingDayOfMonth: undefined,
      providerConfigDefaults: controllerProvisioningDefaults,
    });
    typesRepository.findByIdOrThrow = jest.fn().mockResolvedValue({
      id: 'stype-1',
      provider: 'digital-ocean',
      configSchema: { required: ['region'] },
    });
    subscriptionsRepository.create = jest.fn().mockResolvedValue({
      id: 'sub-1',
      userId: 'user-1',
      planId: 'plan-1',
      status: SubscriptionStatus.ACTIVE,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    itemsRepository.create = jest.fn().mockResolvedValue({ id: 'item-1' });
    (availabilityService.checkAvailability as jest.Mock).mockResolvedValue({ isAvailable: true });
    (provisioningService.provision as jest.Mock).mockResolvedValue({ serverId: 'do-srv-1' });

    await service.createSubscription('user-1', 'plan-1', {
      region: 'fra1',
      serverType: 's-1vcpu-1gb',
    });

    expect(availabilityService.checkAvailability).toHaveBeenCalledWith('digital-ocean', 'fra1', 's-1vcpu-1gb', {});

    await provisionCreatedItem({ provider: 'digital-ocean' });

    expect(provisioningService.provision).toHaveBeenCalledWith(
      'digital-ocean',
      expect.objectContaining({
        name: 'awesome-armadillo-abc12',
        serverType: 's-1vcpu-1gb',
        location: 'fra1',
      }),
      expect.objectContaining({ apiToken: 'test-token' }),
    );
    expect(itemsRepository.updateProviderReference).toHaveBeenCalledWith('item-1', 'do-srv-1');
    expect(provisioningService.ensurePublicIpForDns).toHaveBeenCalled();
    expect(serviceHostnameDnsService.createHostnameRecord).toHaveBeenCalledWith(
      expect.any(String),
      'awesome-armadillo-abc12',
      '1.2.3.4',
      dnsTarget,
    );
  });

  it('creates the hostname DNS record for digital-ocean when public IP appears after polling', async () => {
    plansRepository.findByIdOrThrow = jest.fn().mockResolvedValue({
      isActive: true,
      id: 'plan-1',
      serviceTypeId: 'stype-1',
      billingIntervalType: BillingIntervalType.DAY,
      billingIntervalValue: 1,
      billingDayOfMonth: undefined,
      providerConfigDefaults: controllerProvisioningDefaults,
    });
    typesRepository.findByIdOrThrow = jest.fn().mockResolvedValue({
      id: 'stype-1',
      provider: 'digital-ocean',
      configSchema: { required: ['region'] },
    });
    subscriptionsRepository.create = jest.fn().mockResolvedValue({
      id: 'sub-1',
      userId: 'user-1',
      planId: 'plan-1',
      status: SubscriptionStatus.ACTIVE,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    itemsRepository.create = jest.fn().mockResolvedValue({ id: 'item-1' });
    (availabilityService.checkAvailability as jest.Mock).mockResolvedValue({ isAvailable: true });
    (provisioningService.provision as jest.Mock).mockResolvedValue({ serverId: 'do-srv-1' });
    provisioningService.getServerInfo.mockResolvedValue({ publicIp: '' });
    provisioningService.ensurePublicIpForDns.mockResolvedValue('10.0.0.99');

    await service.createSubscription('user-1', 'plan-1', {
      region: 'fra1',
      serverType: 's-1vcpu-1gb',
    });
    await provisionCreatedItem({ provider: 'digital-ocean' });

    expect(serviceHostnameDnsService.createHostnameRecord).toHaveBeenCalledWith(
      expect.any(String),
      'awesome-armadillo-abc12',
      '10.0.0.99',
      dnsTarget,
    );
  });

  it('strips customer region override when allowCustomerLocationSelection is false', async () => {
    (validateConfigSchema as jest.Mock).mockReturnValue([]);
    plansRepository.findByIdOrThrow = jest.fn().mockResolvedValue({
      isActive: true,
      id: 'plan-1',
      serviceTypeId: 'stype-1',
      billingIntervalType: BillingIntervalType.DAY,
      billingIntervalValue: 1,
      billingDayOfMonth: undefined,
      allowCustomerLocationSelection: false,
      providerConfigDefaults: {
        ...controllerProvisioningDefaults,
        region: 'fsn1',
        serverType: 'cx23',
        service: 'agenstra-controller',
        authenticationMethod: 'api-key',
      },
    });
    typesRepository.findByIdOrThrow = jest.fn().mockResolvedValue({
      id: 'stype-1',
      provider: 'hetzner',
      configSchema: {},
    });
    subscriptionsRepository.create = jest.fn().mockResolvedValue({
      id: 'sub-1',
      userId: 'user-1',
      planId: 'plan-1',
      status: SubscriptionStatus.ACTIVE,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    itemsRepository.create = jest.fn().mockResolvedValue({ id: 'item-1' });
    (availabilityService.checkAvailability as jest.Mock).mockResolvedValue({ isAvailable: true });
    (provisioningService.provision as jest.Mock).mockResolvedValue({ serverId: 'srv-1' });

    await service.createSubscription('user-1', 'plan-1', {
      region: 'nbg1',
      serverType: 'cx23',
      service: 'agenstra-controller',
      authenticationMethod: 'api-key',
    });

    expect(availabilityService.checkAvailability).toHaveBeenCalledWith('hetzner', 'fsn1', 'cx23', {});
  });

  it('applies customer region override when allowCustomerLocationSelection is true', async () => {
    (validateConfigSchema as jest.Mock).mockReturnValue([]);
    plansRepository.findByIdOrThrow = jest.fn().mockResolvedValue({
      isActive: true,
      id: 'plan-1',
      serviceTypeId: 'stype-1',
      billingIntervalType: BillingIntervalType.DAY,
      billingIntervalValue: 1,
      billingDayOfMonth: undefined,
      allowCustomerLocationSelection: true,
      providerConfigDefaults: {
        ...controllerProvisioningDefaults,
        region: 'fsn1',
        serverType: 'cx23',
        service: 'agenstra-controller',
        authenticationMethod: 'api-key',
      },
    });
    typesRepository.findByIdOrThrow = jest.fn().mockResolvedValue({
      id: 'stype-1',
      provider: 'hetzner',
      configSchema: {},
    });
    subscriptionsRepository.create = jest.fn().mockResolvedValue({
      id: 'sub-1',
      userId: 'user-1',
      planId: 'plan-1',
      status: SubscriptionStatus.ACTIVE,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    itemsRepository.create = jest.fn().mockResolvedValue({ id: 'item-1' });
    (availabilityService.checkAvailability as jest.Mock).mockResolvedValue({ isAvailable: true });
    (provisioningService.provision as jest.Mock).mockResolvedValue({ serverId: 'srv-1' });

    await service.createSubscription('user-1', 'plan-1', {
      region: 'nbg1',
      serverType: 'cx23',
      service: 'agenstra-controller',
      authenticationMethod: 'api-key',
    });

    expect(availabilityService.checkAvailability).toHaveBeenCalledWith('hetzner', 'nbg1', 'cx23', {});
  });

  it('creates subscription with only provider-compatible addons', async () => {
    const compatibleAddon = {
      id: 'addon-1',
      key: 'backup',
      name: 'Backup',
      isActive: true,
      compatibleProviders: ['hetzner'],
    };

    plansRepository.findByIdOrThrow = jest.fn().mockResolvedValue({
      isActive: true,
      id: 'plan-1',
      serviceTypeId: 'stype-1',
      billingIntervalType: BillingIntervalType.DAY,
      billingIntervalValue: 1,
      billingDayOfMonth: undefined,
      providerConfigDefaults: {
        ...controllerProvisioningDefaults,
        allowedAddonIds: ['addon-1', 'addon-2'],
      },
    });
    typesRepository.findByIdOrThrow = jest.fn().mockResolvedValue({
      id: 'stype-1',
      provider: 'hetzner',
      configSchema: { required: ['location'] },
    });
    (addonService.resolveOrderAddonSelection as jest.Mock).mockResolvedValue({
      compatible: [compatibleAddon],
      incompatible: [
        { id: 'addon-2', key: 'do-only', name: 'DO only', isActive: true, compatibleProviders: ['digital-ocean'] },
      ],
    });
    subscriptionsRepository.create = jest.fn().mockResolvedValue({
      id: 'sub-1',
      userId: 'user-1',
      planId: 'plan-1',
      status: SubscriptionStatus.ACTIVE,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    itemsRepository.create = jest.fn().mockResolvedValue({ id: 'item-1' });
    (availabilityService.checkAvailability as jest.Mock).mockResolvedValue({ isAvailable: true });

    await service.createSubscription(
      'user-1',
      'plan-1',
      { location: 'fsn1', serverType: 'cx23' },
      true,
      undefined,
      undefined,
      ['addon-1', 'addon-2'],
      { 'addon-1': { KEY: 'a' }, 'addon-2': { KEY: 'b' } },
    );

    expect(addonLifecycleService.createPendingSubscriptionAddons).toHaveBeenCalledWith(
      expect.objectContaining({
        addons: [compatibleAddon],
        addonConfigs: { 'addon-1': { KEY: 'a' } },
      }),
    );

    // A refused or missing add-on setting must not leave a subscription behind.
    (addonService.resolveOrderAddonSelection as jest.Mock).mockResolvedValue({
      compatible: [
        {
          ...compatibleAddon,
          configSchema: { environmentVariables: [{ key: 'KEY', label: 'Key', showInOrderForm: true }] },
        },
      ],
      incompatible: [],
    });
    (subscriptionsRepository.create as jest.Mock).mockClear();

    for (const configs of [{ 'addon-1': { OTHER: 'a' } }, undefined]) {
      await expect(
        service.createSubscription(
          'user-1',
          'plan-1',
          { location: 'fsn1', serverType: 'cx23' },
          true,
          undefined,
          undefined,
          ['addon-1'],
          configs,
        ),
      ).rejects.toThrow(BadRequestException);
    }

    expect(subscriptionsRepository.create).not.toHaveBeenCalled();
  });

  it('throws BadRequestException when customer profile is null', async () => {
    (customerProfilesService.getByUserId as jest.Mock).mockResolvedValue(null);
    (customerProfilesService.isProfileComplete as jest.Mock).mockReturnValue(false);

    await expect(service.createSubscription('user-1', 'plan-1')).rejects.toThrow(BadRequestException);
    await expect(service.createSubscription('user-1', 'plan-1')).rejects.toThrow(
      'Customer billing profile must be complete before ordering',
    );
    expect(plansRepository.findByIdOrThrow).not.toHaveBeenCalled();
  });

  it('throws BadRequestException when customer profile is incomplete', async () => {
    (customerProfilesService.getByUserId as jest.Mock).mockResolvedValue({
      ...completeProfile,
      firstName: null,
    });
    (customerProfilesService.isProfileComplete as jest.Mock).mockReturnValue(false);

    await expect(service.createSubscription('user-1', 'plan-1')).rejects.toThrow(BadRequestException);
    await expect(service.createSubscription('user-1', 'plan-1')).rejects.toThrow(
      'Customer billing profile must be complete before ordering',
    );
    expect(plansRepository.findByIdOrThrow).not.toHaveBeenCalled();
  });

  it('rejects cancel when policy disallows', async () => {
    subscriptionsRepository.findByIdOrThrow = jest.fn().mockResolvedValue({
      id: 'sub-1',
      userId: 'user-1',
      planId: 'plan-1',
      createdAt: new Date(),
      currentPeriodEnd: new Date(),
      status: SubscriptionStatus.ACTIVE,
    });
    plansRepository.findByIdOrThrow = jest.fn().mockResolvedValue({
      isActive: true,
      id: 'plan-1',
      cancelAtPeriodEnd: true,
      billInAdvance: false,
      autoRecalculatePriceDaily: false,
      minCommitmentDays: 10,
      noticeDays: 0,
    });

    await expect(service.cancelSubscription('sub-1', 'user-1')).rejects.toThrow(BadRequestException);
  });

  it('queues withdrawal for unprovisioned subscription without tearing down inline', async () => {
    subscriptionsRepository.findByIdOrThrow = jest
      .fn()
      .mockResolvedValueOnce({
        id: 'sub-1',
        userId: 'user-1',
        planId: 'plan-1',
        status: SubscriptionStatus.ACTIVE,
      })
      .mockResolvedValueOnce({
        id: 'sub-1',
        userId: 'user-1',
        planId: 'plan-1',
        status: SubscriptionStatus.ACTIVE,
      })
      .mockResolvedValueOnce({
        id: 'sub-1',
        userId: 'user-1',
        planId: 'plan-1',
        status: SubscriptionStatus.PENDING_WITHDRAWAL,
        withdrawnAt: new Date(),
        withdrawPhase: 'unprovisioned',
      });
    subscriptionsRepository.update = jest.fn().mockResolvedValue(undefined);
    plansRepository.findByIdOrThrow = jest.fn().mockResolvedValue({ id: 'plan-1', serviceTypeId: 'st-1' });
    typesRepository.findByIdOrThrow = jest.fn().mockResolvedValue({ id: 'st-1', disallowStatutoryWithdrawal: false });
    itemsRepository.findBySubscription = jest
      .fn()
      .mockResolvedValue([{ provisioningStatus: 'pending', createdAt: new Date() }]);

    const result = await service.withdrawSubscription('sub-1', 'user-1');

    expect(backordersRepository.cancelPendingForUserPlan).toHaveBeenCalledWith('user-1', 'plan-1');
    expect(subscriptionsRepository.update).toHaveBeenCalledWith('sub-1', {
      status: SubscriptionStatus.PENDING_WITHDRAWAL,
      withdrawnAt: expect.any(Date),
      withdrawPhase: 'unprovisioned',
    });
    // Undelivered: the whole invoiced price.
    expect(withdrawalRefundService.estimateRefundGross).toHaveBeenCalledWith(expect.anything(), true);
    expect(result.subscription.status).toBe(SubscriptionStatus.PENDING_WITHDRAWAL);
    expect(result.withdrawalResult?.paymentRefundStatus).toBe('not_applicable');
  });

  it('queues withdrawal for provisioned subscription with an estimated refund', async () => {
    subscriptionsRepository.findByIdOrThrow = jest
      .fn()
      .mockResolvedValueOnce({
        id: 'sub-1',
        userId: 'user-1',
        planId: 'plan-1',
        status: SubscriptionStatus.ACTIVE,
      })
      .mockResolvedValueOnce({
        id: 'sub-1',
        userId: 'user-1',
        planId: 'plan-1',
        status: SubscriptionStatus.ACTIVE,
      })
      .mockResolvedValueOnce({
        id: 'sub-1',
        userId: 'user-1',
        planId: 'plan-1',
        status: SubscriptionStatus.PENDING_WITHDRAWAL,
        withdrawnAt: new Date(),
        withdrawPhase: 'withdrawal_period',
      });
    subscriptionsRepository.update = jest.fn().mockResolvedValue(undefined);
    plansRepository.findByIdOrThrow = jest.fn().mockResolvedValue({ id: 'plan-1', serviceTypeId: 'st-1' });
    typesRepository.findByIdOrThrow = jest.fn().mockResolvedValue({ id: 'st-1', disallowStatutoryWithdrawal: false });
    itemsRepository.findBySubscription = jest
      .fn()
      .mockResolvedValue([{ provisioningStatus: 'active', provisionedAt: new Date(), createdAt: new Date() }]);
    (withdrawalRefundService.estimateRefundGross as jest.Mock).mockResolvedValue(42);

    const result = await service.withdrawSubscription('sub-1', 'user-1');

    expect(subscriptionsRepository.update).toHaveBeenCalledWith('sub-1', {
      status: SubscriptionStatus.PENDING_WITHDRAWAL,
      withdrawnAt: expect.any(Date),
      withdrawPhase: 'withdrawal_period',
    });
    expect(withdrawalRefundService.applyProvisionedWithdrawalRefund).not.toHaveBeenCalled();
    expect(result.withdrawalResult?.refundGross).toBe(42);
    expect(result.withdrawalResult?.paymentRefundStatus).toBe('pending');
  });

  it('shows the expected refund: the whole price before the delivery, the unused time after it', async () => {
    const estimate = (withdrawalRefundService.estimateRefundGross as jest.Mock).mockReset().mockResolvedValue(59.5);
    const subscription = { id: 'sub-1', userId: 'user-1', status: SubscriptionStatus.ACTIVE } as never;
    const show = async (item: object) =>
      await service.mapToResponse(subscription, [{ createdAt: new Date(), ...item }] as never, {
        disallowStatutoryWithdrawal: false,
      });

    expect(await show({ provisioningStatus: 'pending' })).toMatchObject({
      withdrawalEligibility: { canWithdraw: true, estimatedRefundGross: 59.5 },
    });
    expect(estimate).toHaveBeenLastCalledWith(subscription, true);
    await show({ provisioningStatus: 'active', provisionedAt: new Date() });
    expect(estimate).toHaveBeenLastCalledWith(subscription, false);
  });

  it('queues instant cancel for an active subscription', async () => {
    subscriptionsRepository.findByIdOrThrow = jest
      .fn()
      .mockResolvedValueOnce({
        id: 'sub-1',
        userId: 'user-1',
        planId: 'plan-1',
        status: SubscriptionStatus.ACTIVE,
      })
      .mockResolvedValueOnce({
        id: 'sub-1',
        userId: 'user-1',
        planId: 'plan-1',
        status: SubscriptionStatus.ACTIVE,
      })
      .mockResolvedValueOnce({
        id: 'sub-1',
        userId: 'user-1',
        planId: 'plan-1',
        status: SubscriptionStatus.PENDING_INSTANT_CANCEL,
        instantRemoval: true,
        instantCanceledAt: new Date(),
      });
    subscriptionsRepository.update = jest.fn().mockResolvedValue(undefined);
    plansRepository.findByIdOrThrow = jest.fn().mockResolvedValue({ id: 'plan-1', serviceTypeId: 'st-1' });

    const result = await service.instantCancelSubscription('sub-1', 'user-1');

    expect(backordersRepository.cancelPendingForUserPlan).toHaveBeenCalledWith('user-1', 'plan-1');
    expect(subscriptionsRepository.update).toHaveBeenCalledWith('sub-1', {
      status: SubscriptionStatus.PENDING_INSTANT_CANCEL,
      instantRemoval: true,
      instantCanceledAt: expect.any(Date),
      cancelEffectiveAt: null,
    });
    expect(result.subscription.status).toBe(SubscriptionStatus.PENDING_INSTANT_CANCEL);
  });

  it('rejects instant cancel when status is not allowed', async () => {
    subscriptionsRepository.findByIdOrThrow = jest.fn().mockResolvedValue({
      id: 'sub-1',
      userId: 'user-1',
      planId: 'plan-1',
      status: SubscriptionStatus.PENDING_WITHDRAWAL,
    });

    await expect(service.instantCancelSubscription('sub-1', 'user-1')).rejects.toThrow(
      'Instant cancel is not permitted for this subscription',
    );
  });

  describe('provisionSubscriptionItem', () => {
    it('skips when the item is not found', async () => {
      (itemsRepository.findByIdWithRelations as jest.Mock).mockResolvedValue(null);

      await service.provisionSubscriptionItem('missing');

      expect(provisioningService.provision).not.toHaveBeenCalled();
    });

    it('skips when the item is no longer pending', async () => {
      (itemsRepository.findByIdWithRelations as jest.Mock).mockResolvedValue({
        id: 'item-1',
        provisioningStatus: 'active',
        providerReference: 'srv-1',
        subscription: { status: SubscriptionStatus.ACTIVE },
      });

      await service.provisionSubscriptionItem('item-1');

      expect(provisioningService.provision).not.toHaveBeenCalled();
    });

    it('skips when the subscription is not active', async () => {
      (itemsRepository.findByIdWithRelations as jest.Mock).mockResolvedValue({
        id: 'item-1',
        provisioningStatus: 'pending',
        configSnapshot: { region: 'fsn1', serverType: 'cx23' },
        subscription: { status: SubscriptionStatus.PENDING_CANCEL },
        serviceType: { provider: 'hetzner' },
      });

      await service.provisionSubscriptionItem('item-1');

      expect(provisioningService.provision).not.toHaveBeenCalled();
      expect(hostnameReservationService.reserveHostname).not.toHaveBeenCalled();
    });

    it('provisions a pending item when invoked by the job', async () => {
      (itemsRepository.findByIdWithRelations as jest.Mock).mockResolvedValue({
        id: 'item-1',
        serviceTypeId: 'stype-1',
        provisioningStatus: 'pending',
        providerReference: undefined,
        configSnapshot: {
          ...controllerProvisioningDefaults,
          region: 'fsn1',
          serverType: 'cx23',
        },
        subscription: {
          id: 'sub-1',
          userId: 'user-1',
          planId: 'plan-1',
          status: SubscriptionStatus.ACTIVE,
          autoBackorder: false,
        },
        serviceType: { id: 'stype-1', provider: 'hetzner' },
      });
      (provisioningService.provision as jest.Mock).mockResolvedValue({ serverId: 'srv-1' });

      await service.provisionSubscriptionItem('item-1');

      expect(hostnameReservationService.reserveHostname).toHaveBeenCalledWith('item-1');
      expect(provisioningService.provision).toHaveBeenCalled();
      expect(itemsRepository.updateProviderReference).toHaveBeenCalledWith('item-1', 'srv-1');
      expect(sshExecutor.waitUntilReachable).toHaveBeenCalledWith('1.2.3.4', 22, {
        timeoutMs: 29_000,
      });
      expect(sshExecutor.exec).toHaveBeenCalledWith('1.2.3.4', 22, 'root', expect.any(String), 'true', {
        commandTimeoutMs: 15_000,
        subscriptionItemId: 'item-1',
      });
      expect(itemsRepository.updateProvisioningStatus).toHaveBeenCalledWith('item-1', 'active');
    });

    it('retries SSH login until success within the retry window', async () => {
      jest.useFakeTimers();
      (itemsRepository.findByIdWithRelations as jest.Mock).mockResolvedValue({
        id: 'item-1',
        serviceTypeId: 'stype-1',
        provisioningStatus: 'pending',
        providerReference: undefined,
        configSnapshot: {
          ...controllerProvisioningDefaults,
          region: 'fsn1',
          serverType: 'cx23',
        },
        subscription: {
          id: 'sub-1',
          userId: 'user-1',
          planId: 'plan-1',
          status: SubscriptionStatus.ACTIVE,
          autoBackorder: false,
        },
        serviceType: { id: 'stype-1', provider: 'hetzner' },
      });
      (provisioningService.provision as jest.Mock).mockResolvedValue({ serverId: 'srv-1' });
      sshExecutor.exec
        .mockResolvedValueOnce({ stdout: '', stderr: 'Permission denied', code: 255 })
        .mockResolvedValueOnce({ stdout: '', stderr: '', code: 0 });

      const promise = service.provisionSubscriptionItem('item-1');

      await jest.runAllTimersAsync();
      await promise;

      expect(sshExecutor.exec).toHaveBeenCalledTimes(2);
      expect(itemsRepository.updateProvisioningStatus).toHaveBeenCalledWith('item-1', 'active');
      jest.useRealTimers();
    });

    it('continues provisioning when SSH login probe fails after server creation', async () => {
      jest.useFakeTimers();
      (itemsRepository.findByIdWithRelations as jest.Mock).mockResolvedValue({
        id: 'item-1',
        serviceTypeId: 'stype-1',
        provisioningStatus: 'pending',
        providerReference: undefined,
        configSnapshot: {
          ...controllerProvisioningDefaults,
          region: 'fsn1',
          serverType: 'cx23',
        },
        subscription: {
          id: 'sub-1',
          userId: 'user-1',
          planId: 'plan-1',
          status: SubscriptionStatus.ACTIVE,
          autoBackorder: false,
        },
        serviceType: { id: 'stype-1', provider: 'hetzner' },
      });
      (provisioningService.provision as jest.Mock).mockResolvedValue({ serverId: 'srv-1' });
      sshExecutor.exec.mockResolvedValue({ stdout: '', stderr: 'Permission denied', code: 255 });

      const promise = service.provisionSubscriptionItem('item-1');

      await jest.runAllTimersAsync();
      await promise;

      expect(sshExecutor.exec.mock.calls.length).toBeGreaterThan(1);
      expect(itemsRepository.updateProviderReference).toHaveBeenCalledWith('item-1', 'srv-1');
      expect(itemsRepository.updateProvisioningStatus).toHaveBeenCalledWith('item-1', 'active');
      expect(itemsRepository.updateProvisioningStatus).not.toHaveBeenCalledWith('item-1', 'failed');
      expect(serviceHostnameDnsService.createHostnameRecord).toHaveBeenCalledWith(
        expect.any(String),
        'awesome-armadillo-abc12',
        '1.2.3.4',
        dnsTarget,
      );
      jest.useRealTimers();
    });

    it('skips SSH readiness when the provisioned server has no public IP', async () => {
      (itemsRepository.findByIdWithRelations as jest.Mock).mockResolvedValue({
        id: 'item-1',
        serviceTypeId: 'stype-1',
        provisioningStatus: 'pending',
        providerReference: undefined,
        configSnapshot: {
          ...controllerProvisioningDefaults,
          region: 'fsn1',
          serverType: 'cx23',
        },
        subscription: {
          id: 'sub-1',
          userId: 'user-1',
          planId: 'plan-1',
          status: SubscriptionStatus.ACTIVE,
          autoBackorder: false,
        },
        serviceType: { id: 'stype-1', provider: 'hetzner' },
      });
      (provisioningService.provision as jest.Mock).mockResolvedValue({ serverId: 'srv-1' });
      provisioningService.getServerInfo.mockResolvedValue({ publicIp: undefined });
      provisioningService.ensurePublicIpForDns.mockResolvedValue(undefined);

      await service.provisionSubscriptionItem('item-1');

      expect(sshExecutor.waitUntilReachable).not.toHaveBeenCalled();
      expect(sshExecutor.exec).not.toHaveBeenCalled();
      expect(itemsRepository.updateProvisioningStatus).toHaveBeenCalledWith('item-1', 'active');
      expect(serviceHostnameDnsService.createHostnameRecord).not.toHaveBeenCalled();
    });

    it('provisions using configSnapshot.provider over service type primary', async () => {
      (itemsRepository.findByIdWithRelations as jest.Mock).mockResolvedValue({
        id: 'item-1',
        serviceTypeId: 'stype-1',
        provisioningStatus: 'pending',
        providerReference: undefined,
        configSnapshot: {
          ...controllerProvisioningDefaults,
          provider: 'digital-ocean',
          region: 'fra1',
          serverType: 's-1vcpu-1gb',
        },
        subscription: {
          id: 'sub-1',
          userId: 'user-1',
          planId: 'plan-1',
          status: SubscriptionStatus.ACTIVE,
          autoBackorder: false,
        },
        serviceType: {
          id: 'stype-1',
          provider: 'hetzner',
          allowedProviders: ['hetzner', 'digital-ocean'],
        },
      });
      (provisioningService.provision as jest.Mock).mockResolvedValue({ serverId: 'srv-do-1' });

      await service.provisionSubscriptionItem('item-1');

      expect(provisioningService.provision).toHaveBeenCalledWith(
        'digital-ocean',
        expect.objectContaining({
          serverType: 's-1vcpu-1gb',
          location: 'fra1',
        }),
        expect.any(Object),
      );
    });

    it('skips SSH readiness for non-server providers', async () => {
      (itemsRepository.findByIdWithRelations as jest.Mock).mockResolvedValue({
        id: 'item-1',
        provisioningStatus: 'pending',
        subscription: { status: SubscriptionStatus.ACTIVE },
        serviceType: { provider: 'manual' },
      });

      await service.provisionSubscriptionItem('item-1');

      expect(provisioningService.provision).not.toHaveBeenCalled();
      expect(sshExecutor.waitUntilReachable).not.toHaveBeenCalled();
      expect(sshExecutor.exec).not.toHaveBeenCalled();
      expect(itemsRepository.updateProvisioningStatus).toHaveBeenCalledWith('item-1', 'active');
    });
  });
  describe('provisionSubscriptionItem OS image', () => {
    const updateConfigSnapshot = jest.fn();

    function pendingItem(configSnapshot: Record<string, unknown>) {
      (itemsRepository.findByIdWithRelations as jest.Mock).mockResolvedValue({
        id: 'item-1',
        serviceTypeId: 'stype-1',
        provisioningStatus: 'pending',
        providerReference: undefined,
        configSnapshot: { ...controllerProvisioningDefaults, region: 'fsn1', serverType: 'cx23', ...configSnapshot },
        subscription: {
          id: 'sub-1',
          userId: 'user-1',
          planId: 'plan-1',
          status: SubscriptionStatus.ACTIVE,
          autoBackorder: false,
        },
        serviceType: { id: 'stype-1', provider: 'hetzner' },
      });
    }

    beforeEach(() => {
      (itemsRepository as unknown as { updateConfigSnapshot: jest.Mock }).updateConfigSnapshot = updateConfigSnapshot;
      updateConfigSnapshot.mockReset();
      providerCatalogDispatchService.supportsOsImageSelection.mockReturnValue(true);
      (provisioningService.provision as jest.Mock).mockResolvedValue({ serverId: 'srv-1' });
      provisioningService.getServerInfo.mockResolvedValue({ publicIp: undefined });
      provisioningService.ensurePublicIpForDns.mockResolvedValue(undefined);
    });

    afterEach(() => {
      providerCatalogDispatchService.supportsOsImageSelection.mockReturnValue(false);
    });

    it('passes the snapshot image keys to provision without rewriting the snapshot', async () => {
      pendingItem({ osImage: 'debian-12', osImageProviderRef: 'debian-12' });

      await service.provisionSubscriptionItem('item-1');

      expect(provisioningService.provision).toHaveBeenCalledWith(
        'hetzner',
        expect.objectContaining({ osImage: 'debian-12', osImageProviderRef: 'debian-12' }),
        expect.any(Object),
      );
      expect(updateConfigSnapshot).not.toHaveBeenCalled();
      expect(billingNotificationPublisher.publishSubscriptionProvisioned).toHaveBeenCalledWith(
        expect.objectContaining({ itemId: 'item-1', osImage: 'debian-12' }),
      );
    });

    it('records the default image on items ordered without one', async () => {
      pendingItem({});

      await service.provisionSubscriptionItem('item-1');

      const config = (provisioningService.provision as jest.Mock).mock.calls[0][1];

      expect(config.osImage).toBe('ubuntu-26.04');
      expect(config).not.toHaveProperty('osImageProviderRef');
      expect(updateConfigSnapshot).toHaveBeenCalledWith(
        'item-1',
        expect.objectContaining({ osImage: 'ubuntu-26.04', serverType: 'cx23' }),
      );
      expect(billingNotificationPublisher.publishSubscriptionProvisioned).toHaveBeenCalledWith(
        expect.objectContaining({ osImage: 'ubuntu-26.04' }),
      );
    });

    it('sends no image keys and a null osImage for providers without OS image support', async () => {
      providerCatalogDispatchService.supportsOsImageSelection.mockReturnValue(false);
      pendingItem({});

      await service.provisionSubscriptionItem('item-1');

      const config = (provisioningService.provision as jest.Mock).mock.calls[0][1];

      expect(config).not.toHaveProperty('osImage');
      expect(updateConfigSnapshot).not.toHaveBeenCalled();
      expect(billingNotificationPublisher.publishSubscriptionProvisioned).toHaveBeenCalledWith(
        expect.objectContaining({ osImage: null }),
      );
    });
  });

  describe('plans that ship goods out of stock', () => {
    const shortage = { articleId: 'art-1', name: 'Router', missing: 1, allowBackorders: true };
    const subscriptionShop = {
      shipsGoods: jest.fn().mockReturnValue(true),
      resolveDeliveryAddress: jest.fn().mockResolvedValue({ name: 'Customer' }),
      assertShippable: jest.fn().mockResolvedValue(undefined),
      withReservationLock: jest.fn((fn: () => unknown) => fn()),
      shortages: jest.fn().mockResolvedValue([shortage]),
    };
    const withShop = () =>
      Object.assign(Object.create(Object.getPrototypeOf(service)), service, {
        subscriptionShop,
      }) as SubscriptionService;
    const plan = { id: 'plan-g', serviceTypeId: 'st-1', billingIntervalType: BillingIntervalType.MONTH };

    it('never backorders an order into a customer cloud account (the backorder would run on the platform)', async () => {
      (backorderService.create as jest.Mock).mockClear();
      jest.spyOn(subscriptionOrderPreparationService, 'prepareForUser').mockResolvedValue({
        plan,
        selectedAddons: [],
        sanitizedRequested: {},
        effectiveConfig: {},
        customerCloudAccountId: 'cca-1',
        priceVariant: 'customer_cloud',
      } as never);

      await expect(withShop().createSubscription('user-1', 'plan-g', {}, true)).rejects.toThrow(ConflictException);
      expect(backorderService.create).not.toHaveBeenCalled();
    });

    it('never backorders a pending customer cloud order without an account yet', async () => {
      (backorderService.create as jest.Mock).mockClear();
      jest.spyOn(subscriptionOrderPreparationService, 'prepareForUser').mockResolvedValue({
        plan,
        selectedAddons: [],
        sanitizedRequested: {},
        effectiveConfig: {},
        customerCloudAccountId: null,
        priceVariant: 'customer_cloud',
      } as never);

      await expect(withShop().createSubscription('user-1', 'plan-g', {}, true)).rejects.toThrow(ConflictException);
      expect(backorderService.create).not.toHaveBeenCalled();
    });

    it('still backorders platform orders', async () => {
      (backorderService.create as jest.Mock).mockClear();
      jest.spyOn(subscriptionOrderPreparationService, 'prepareForUser').mockResolvedValue({
        plan,
        selectedAddons: [],
        sanitizedRequested: {},
        effectiveConfig: {},
        customerCloudAccountId: null,
        priceVariant: 'standard',
      } as never);

      await withShop()
        .createSubscription('user-1', 'plan-g', {}, true)
        .catch(() => undefined);
      expect(backorderService.create).toHaveBeenCalledWith(expect.objectContaining({ planId: 'plan-g' }));
    });
  });

  describe('orders that wait for confirmation', () => {
    const subscriptionShop = {
      assertMayAwaitConfirmation: jest.fn(),
      shipsGoods: jest.fn().mockReturnValue(false),
      withReservationLock: jest.fn((fn: () => unknown) => fn()),
    };

    it('checks the cap again under the reservation lock before creating the subscription', async () => {
      // The service with the (optional) plan shop wired in, sharing every other dependency of the suite.
      const withShop = Object.assign(Object.create(Object.getPrototypeOf(service)), service, {
        subscriptionShop,
      }) as SubscriptionService;
      const plan = { id: 'plan-c', orderHandling: 'confirmation', billingIntervalType: BillingIntervalType.MONTH };

      jest
        .spyOn(subscriptionOrderPreparationService, 'prepareForUser')
        .mockResolvedValue({ plan, selectedAddons: [] } as never);
      const create = jest.spyOn(withShop, 'createSubscriptionFromPrepared').mockResolvedValue({ id: 'sub-c' } as never);

      // Fast check passes; a parallel order took the last slot before the lock.
      subscriptionShop.assertMayAwaitConfirmation
        .mockResolvedValueOnce(undefined)
        .mockRejectedValueOnce(new Error('At most 5 orders may wait for confirmation at a time'));

      await expect(withShop.createSubscription('user-1', 'plan-c')).rejects.toThrow('At most 5');
      expect(subscriptionShop.withReservationLock).toHaveBeenCalledTimes(1);
      expect(create).not.toHaveBeenCalled();

      subscriptionShop.assertMayAwaitConfirmation.mockResolvedValue(undefined);
      await expect(withShop.createSubscription('user-1', 'plan-c')).resolves.toEqual({ id: 'sub-c' });
      expect(create).toHaveBeenCalledTimes(1);
    });
  });
});
