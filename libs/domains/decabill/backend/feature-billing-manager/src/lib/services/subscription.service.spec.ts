import { BadRequestException } from '@nestjs/common';

import { BillingIntervalType } from '../entities/service-plan.entity';
import { SubscriptionStatus } from '../entities/subscription.entity';
import { SubscriptionOrderPreparationService } from '../offers/services/subscription-order-preparation.service';
import { BackordersRepository } from '../repositories/backorders.repository';
import { ServicePlansRepository } from '../repositories/service-plans.repository';
import { ServiceTypesRepository } from '../repositories/service-types.repository';
import { SubscriptionItemsRepository } from '../repositories/subscription-items.repository';
import { SubscriptionsRepository } from '../repositories/subscriptions.repository';
import { normalizeCloudInitService } from '../utils/cloud-init/cloud-init-dispatch.utils';
import { validateConfigSchema } from '../utils/config-validation.utils';

import { AvailabilityService } from './availability.service';
import { BackorderService } from './backorder.service';
import { BillingScheduleService } from './billing-schedule.service';
import { CancellationPolicyService } from './cancellation-policy.service';
import { CloudInitConfigService } from './cloud-init-config.service';
import { CustomerProfilesService } from './customer-profiles.service';
import { PricingService } from './pricing.service';
import { SubscriptionService } from './subscription.service';
import { WithdrawalPolicyService } from './withdrawal-policy.service';
import { WithdrawalRefundService } from './withdrawal-refund.service';

jest.mock('../utils/config-validation.utils', () => ({
  validateConfigSchema: jest.fn().mockReturnValue([]),
}));

jest.mock('../utils/cloud-init/cloud-init-dispatch.utils', () => ({
  normalizeCloudInitService: jest.fn().mockImplementation((service?: string) => {
    if (service === 'agenstra-manager' || service === 'custom') {
      return service;
    }

    return 'agenstra-controller';
  }),
}));

describe('SubscriptionService', () => {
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
    create: jest.fn(),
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
  } as any;
  const hostnameReservationService = {
    reserveHostname: jest.fn().mockResolvedValue('awesome-armadillo-abc12'),
    releaseHostname: jest.fn().mockResolvedValue(undefined),
  } as any;
  const cloudflareDnsService = {
    createARecord: jest.fn().mockResolvedValue(undefined),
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
  const cloudInitConfigService = {
    findByIdForProvisioning: jest.fn(),
    resolveEnvironmentVariables: jest.fn(),
  } as unknown as CloudInitConfigService;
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
  } as unknown as import('./tax-calculation.service').TaxCalculationService;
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
  };
  const addonLifecycleService = {
    createPendingSubscriptionAddons: jest.fn().mockResolvedValue([]),
    listForSubscription: jest.fn().mockResolvedValue([]),
    collectCloudInitScripts: jest.fn().mockReturnValue([]),
    collectInterpolatedCloudInitScripts: jest.fn().mockReturnValue([]),
    appendScriptsToUserData: jest.fn((userData: string) => userData),
    activateAfterProvisioning: jest.fn().mockResolvedValue(undefined),
    teardownForSubscription: jest.fn(),
  };
  const sshExecutor = {
    waitUntilReachable: jest.fn().mockResolvedValue(undefined),
    exec: jest.fn().mockResolvedValue({ stdout: '', stderr: '', code: 0 }),
  };
  const cloudInitDispatchService = {
    buildUserData: jest.fn().mockReturnValue('mock-user-data'),
    prepareProvisioningConfig: jest.fn().mockReturnValue({}),
  };
  const providerRegistry = { getProvider: jest.fn().mockReturnValue(undefined) } as never;
  const subscriptionOrderPreparationService = new SubscriptionOrderPreparationService(
    customerProfilesService,
    plansRepository,
    typesRepository,
    addonService as never,
    availabilityService,
    cloudInitConfigService,
    providerServerTypesService,
    pricingService,
    taxCalculationService,
    invoiceTaxContextService,
    providerCatalogDispatchService,
    providerRegistry,
  );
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
    cloudflareDnsService,
    customerProfilesService,
    cloudInitConfigService,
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
    cloudInitDispatchService as never,
    providerRegistry,
    subscriptionOrderPreparationService,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    (normalizeCloudInitService as jest.Mock).mockImplementation((service?: string) => {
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
    cloudInitDispatchService.buildUserData.mockReturnValue('mock-user-data');
    cloudInitDispatchService.prepareProvisioningConfig.mockReturnValue({});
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

  it('persists per-provisioning stack secrets in the item config before building the user-data', async () => {
    plansRepository.findByIdOrThrow = jest.fn().mockResolvedValue({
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
    itemsRepository.updateConfigSnapshot = jest.fn().mockResolvedValue({});
    (availabilityService.checkAvailability as jest.Mock).mockResolvedValue({ isAvailable: true });
    (provisioningService.provision as jest.Mock).mockResolvedValue({ serverId: 'srv-1' });
    cloudInitDispatchService.prepareProvisioningConfig.mockReturnValue({ loadweaverAdminClaimToken: 'lwc_secret' });

    await service.createSubscription('user-1', 'plan-1', { region: 'fsn1' });
    await provisionCreatedItem();

    expect(itemsRepository.updateConfigSnapshot).toHaveBeenCalledWith(
      'item-1',
      expect.objectContaining({ region: 'fsn1', loadweaverAdminClaimToken: 'lwc_secret' }),
    );
    expect(cloudInitDispatchService.buildUserData).toHaveBeenCalledWith(
      expect.objectContaining({
        effectiveConfig: expect.objectContaining({ loadweaverAdminClaimToken: 'lwc_secret' }),
      }),
    );
  });

  it('uses plan providerConfigDefaults when requestedConfig is not provided', async () => {
    (validateConfigSchema as jest.Mock).mockReturnValue([]);

    plansRepository.findByIdOrThrow = jest.fn().mockResolvedValue({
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
        name: 'awesome-armadillo-abc12',
        serverType: 'cx23',
        location: 'fsn1',
        firewallId: undefined,
        userData: 'mock-user-data',
        sshPublicKey: expect.stringMatching(/^ssh-ed25519 /),
      },
      {},
    );
    // The provider-side key is the same key the user data installs (and the customer can reveal).
    const provisionConfig = (provisioningService.provision as jest.Mock).mock.calls[0][1];
    const userDataParams = (cloudInitDispatchService.buildUserData as jest.Mock).mock.calls[0][0];

    expect(provisionConfig.sshPublicKey).toBe(userDataParams.effectiveConfig.sshPublicKey);
    expect(cloudflareDnsService.createARecord).toHaveBeenCalledWith('awesome-armadillo-abc12', '1.2.3.4');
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
    expect(cloudInitDispatchService.buildUserData).toHaveBeenCalledWith(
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
    expect(cloudInitDispatchService.buildUserData).toHaveBeenCalledWith(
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
      {},
    );
  });

  it('provisions a bare server without CloudInit config when the plan has no provisioning process', async () => {
    plansRepository.findByIdOrThrow = jest.fn().mockResolvedValue({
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
      cloudInitConfigId: 'cfg-evil',
    });
    await provisionCreatedItem();

    expect(itemsRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        configSnapshot: expect.objectContaining({ service: 'none' }),
      }),
    );
    expect(itemsRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        configSnapshot: expect.not.objectContaining({ cloudInitConfigId: expect.anything() }),
      }),
    );
    expect(cloudInitConfigService.findByIdForProvisioning).not.toHaveBeenCalled();
    expect(itemsRepository.updateSshPrivateKey).toHaveBeenCalledWith('item-1', expect.any(String));
    expect(cloudInitDispatchService.buildUserData).toHaveBeenCalledWith(
      expect.objectContaining({
        service: 'none',
        customTemplate: undefined,
        effectiveConfig: expect.objectContaining({ service: 'none', sshPublicKey: expect.any(String) }),
      }),
    );
    expect(provisioningService.provision).toHaveBeenCalledWith(
      'hetzner',
      expect.objectContaining({ userData: 'mock-user-data', serverType: 'cx23', location: 'fsn1' }),
      {},
    );
  });

  it('rejects a no-provisioning order on plans that do not offer it', async () => {
    plansRepository.findByIdOrThrow = jest.fn().mockResolvedValue({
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

  it('resolves custom CloudInit config and env when service is custom', async () => {
    const customTemplate = { id: 'cfg-1', isActive: true };

    (cloudInitConfigService.findByIdForProvisioning as jest.Mock).mockResolvedValue(customTemplate);
    (cloudInitConfigService.resolveEnvironmentVariables as jest.Mock).mockReturnValue({ API_KEY: 'resolved' });
    plansRepository.findByIdOrThrow = jest.fn().mockResolvedValue({
      id: 'plan-1',
      serviceTypeId: 'stype-1',
      billingIntervalType: BillingIntervalType.DAY,
      billingIntervalValue: 1,
      providerConfigDefaults: {
        provisioningOptions: [{ type: 'custom', cloudInitConfigId: 'cfg-1' }],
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

    expect(cloudInitConfigService.findByIdForProvisioning).toHaveBeenCalledWith('cfg-1');
    expect(cloudInitConfigService.resolveEnvironmentVariables).toHaveBeenCalled();
    expect(cloudInitDispatchService.buildUserData).toHaveBeenCalledWith(
      expect.objectContaining({
        service: 'custom',
        customTemplate,
        resolvedCustomEnv: { API_KEY: 'resolved' },
      }),
    );
  });

  it('resolves custom config from provisioningOptionKey when plan offers multiple options', async () => {
    const customTemplate = { id: 'cfg-2', isActive: true };

    (cloudInitConfigService.findByIdForProvisioning as jest.Mock).mockResolvedValue(customTemplate);
    (cloudInitConfigService.resolveEnvironmentVariables as jest.Mock).mockReturnValue({ API_KEY: 'resolved' });
    plansRepository.findByIdOrThrow = jest.fn().mockResolvedValue({
      id: 'plan-1',
      serviceTypeId: 'stype-1',
      billingIntervalType: BillingIntervalType.DAY,
      billingIntervalValue: 1,
      providerConfigDefaults: {
        region: 'fsn1',
        serverType: 'cx23',
        provisioningOptions: [
          { type: 'integrated', service: 'agenstra-controller' },
          { type: 'custom', cloudInitConfigId: 'cfg-2' },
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

    expect(cloudInitConfigService.findByIdForProvisioning).toHaveBeenCalledWith('cfg-2');
  });

  it('orders legacy manager-only plans using requested service without provisioningOptionKey', async () => {
    plansRepository.findByIdOrThrow = jest.fn().mockResolvedValue({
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

    expect(cloudInitDispatchService.buildUserData).toHaveBeenCalledWith(
      expect.objectContaining({ service: 'agenstra-manager' }),
    );
  });

  it('rejects invalid provisioning selections', async () => {
    plansRepository.findByIdOrThrow = jest.fn().mockResolvedValue({
      id: 'plan-1',
      serviceTypeId: 'stype-1',
      billingIntervalType: BillingIntervalType.DAY,
      billingIntervalValue: 1,
      providerConfigDefaults: {
        provisioningOptions: [
          { type: 'integrated', service: 'agenstra-controller' },
          { type: 'custom', cloudInitConfigId: 'cfg-1' },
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

  it('keeps the records and does not backorder when a server was created before the failure', async () => {
    plansRepository.findByIdOrThrow = jest.fn().mockResolvedValue({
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

  it('provisions when provider is digital-ocean', async () => {
    plansRepository.findByIdOrThrow = jest.fn().mockResolvedValue({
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
      {},
    );
    expect(itemsRepository.updateProviderReference).toHaveBeenCalledWith('item-1', 'do-srv-1');
    expect(provisioningService.ensurePublicIpForDns).toHaveBeenCalled();
    expect(cloudflareDnsService.createARecord).toHaveBeenCalledWith('awesome-armadillo-abc12', '1.2.3.4');
  });

  it('creates Cloudflare DNS for digital-ocean when public IP appears after polling', async () => {
    plansRepository.findByIdOrThrow = jest.fn().mockResolvedValue({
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

    expect(cloudflareDnsService.createARecord).toHaveBeenCalledWith('awesome-armadillo-abc12', '10.0.0.99');
  });

  it('strips customer region override when allowCustomerLocationSelection is false', async () => {
    (validateConfigSchema as jest.Mock).mockReturnValue([]);
    plansRepository.findByIdOrThrow = jest.fn().mockResolvedValue({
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
      id: 'plan-1',
      cancelAtPeriodEnd: true,
      billInAdvance: false,
      autoRecalculatePriceDaily: false,
      minCommitmentDays: 10,
      noticeDays: 0,
    });

    await expect(service.cancelSubscription('sub-1', 'user-1')).rejects.toThrow(BadRequestException);
  });

  it('refuses to resume once the cancellation took effect (Loadweaver grace period, M2)', async () => {
    subscriptionsRepository.findByIdOrThrow = jest.fn().mockResolvedValue({
      id: 'sub-1',
      userId: 'user-1',
      planId: 'plan-1',
      status: SubscriptionStatus.PENDING_CANCEL,
      cancelEffectiveAt: new Date(Date.now() - 60_000),
    });
    subscriptionsRepository.update = jest.fn();

    await expect(service.resumeSubscription('sub-1', 'user-1')).rejects.toThrow('SUBSCRIPTION_CANCELLATION_EFFECTIVE');
    expect(subscriptionsRepository.update).not.toHaveBeenCalled();
  });

  it('still resumes before the cancellation takes effect', async () => {
    subscriptionsRepository.findByIdOrThrow = jest.fn().mockResolvedValue({
      id: 'sub-1',
      userId: 'user-1',
      planId: 'plan-1',
      status: SubscriptionStatus.PENDING_CANCEL,
      cancelEffectiveAt: new Date(Date.now() + 86_400_000),
    });
    plansRepository.findByIdOrThrow = jest.fn().mockResolvedValue({ id: 'plan-1', name: 'Plan' });
    subscriptionsRepository.update = jest
      .fn()
      .mockResolvedValue({ id: 'sub-1', userId: 'user-1', planId: 'plan-1', status: SubscriptionStatus.ACTIVE });

    await expect(service.resumeSubscription('sub-1', 'user-1')).resolves.toMatchObject({
      status: SubscriptionStatus.ACTIVE,
    });
    expect(subscriptionsRepository.update).toHaveBeenCalledWith(
      'sub-1',
      expect.objectContaining({ status: SubscriptionStatus.ACTIVE, cancelEffectiveAt: null }),
    );
  });

  describe('Loadweaver data-safe teardown confirmation', () => {
    const activeSubscription = {
      id: 'sub-1',
      userId: 'user-1',
      planId: 'plan-1',
      createdAt: new Date(),
      currentPeriodEnd: new Date(),
      status: SubscriptionStatus.ACTIVE,
    };

    beforeEach(() => {
      subscriptionsRepository.findByIdOrThrow = jest.fn().mockResolvedValue(activeSubscription);
      subscriptionsRepository.update = jest.fn();
      itemsRepository.findBySubscription = jest
        .fn()
        .mockResolvedValue([{ id: 'item-1', configSnapshot: { service: 'loadweaver' } }]);
    });

    it('rejects cancel, withdrawal and instant cancel without confirmDataTeardown', async () => {
      await expect(service.cancelSubscription('sub-1', 'user-1')).rejects.toThrow(
        'LOADWEAVER_TEARDOWN_CONFIRMATION_REQUIRED',
      );
      await expect(service.withdrawSubscription('sub-1', 'user-1')).rejects.toThrow(
        'LOADWEAVER_TEARDOWN_CONFIRMATION_REQUIRED',
      );
      await expect(
        service.instantCancelSubscription('sub-1', 'user-1', { confirmDataTeardown: false }),
      ).rejects.toThrow('LOADWEAVER_TEARDOWN_CONFIRMATION_REQUIRED');
      expect(subscriptionsRepository.update).not.toHaveBeenCalled();
    });

    it('lets a confirmed cancel reach the cancellation policy', async () => {
      plansRepository.findByIdOrThrow = jest.fn().mockResolvedValue({
        id: 'plan-1',
        cancelAtPeriodEnd: true,
        billInAdvance: false,
        autoRecalculatePriceDaily: false,
        minCommitmentDays: 10,
        noticeDays: 0,
      });

      await expect(service.cancelSubscription('sub-1', 'user-1', { confirmDataTeardown: true })).rejects.toThrow(
        BadRequestException,
      );
      expect(plansRepository.findByIdOrThrow).toHaveBeenCalledWith('plan-1');
    });

    it('stores the effective teardown time (effective date + grace) on a confirmed cancel', async () => {
      plansRepository.findByIdOrThrow = jest.fn().mockResolvedValue({
        id: 'plan-1',
        cancelAtPeriodEnd: true,
        billInAdvance: false,
        autoRecalculatePriceDaily: false,
        minCommitmentDays: 0,
        noticeDays: 0,
      });
      subscriptionsRepository.update = jest
        .fn()
        .mockImplementation(async (id, dto) => ({ ...activeSubscription, ...dto }));

      await service.cancelSubscription('sub-1', 'user-1', { confirmDataTeardown: true });

      const dto = (subscriptionsRepository.update as jest.Mock).mock.calls[0][1];

      expect(dto.status).toBe(SubscriptionStatus.PENDING_CANCEL);
      expect(dto.teardownNotBefore.getTime() - new Date(dto.cancelEffectiveAt).getTime()).toBe(7 * 24 * 60 * 60 * 1000);
    });

    it('leaves the teardown time empty for other stacks', async () => {
      itemsRepository.findBySubscription = jest
        .fn()
        .mockResolvedValue([{ id: 'item-1', configSnapshot: { service: 'decabill-billing' } }]);
      plansRepository.findByIdOrThrow = jest.fn().mockResolvedValue({
        id: 'plan-1',
        cancelAtPeriodEnd: true,
        billInAdvance: false,
        autoRecalculatePriceDaily: false,
        minCommitmentDays: 0,
        noticeDays: 0,
      });
      subscriptionsRepository.update = jest
        .fn()
        .mockImplementation(async (id, dto) => ({ ...activeSubscription, ...dto }));

      await service.cancelSubscription('sub-1', 'user-1');

      expect((subscriptionsRepository.update as jest.Mock).mock.calls[0][1].teardownNotBefore).toBeNull();
    });
  });

  describe('Loadweaver teardown grace on withdrawal / instant cancel (M4)', () => {
    const graceMs = 7 * 24 * 60 * 60 * 1000;
    const loadweaverItems = [
      {
        id: 'item-1',
        configSnapshot: { service: 'loadweaver' },
        provisioningStatus: 'active',
        provisionedAt: new Date(),
        createdAt: new Date(),
      },
    ];

    beforeEach(() => {
      subscriptionsRepository.findByIdOrThrow = jest.fn().mockResolvedValue({
        id: 'sub-1',
        userId: 'user-1',
        planId: 'plan-1',
        status: SubscriptionStatus.ACTIVE,
      });
      subscriptionsRepository.update = jest.fn().mockResolvedValue(undefined);
      plansRepository.findByIdOrThrow = jest.fn().mockResolvedValue({ id: 'plan-1', serviceTypeId: 'st-1' });
      typesRepository.findByIdOrThrow = jest.fn().mockResolvedValue({ id: 'st-1', disallowStatutoryWithdrawal: false });
      itemsRepository.findBySubscription = jest.fn().mockResolvedValue(loadweaverItems);
      (withdrawalRefundService.estimateRefundGross as jest.Mock).mockResolvedValue(10);
    });

    it('keeps the server for the grace period on a confirmed customer withdrawal', async () => {
      await service.withdrawSubscription('sub-1', 'user-1', { confirmDataTeardown: true });

      const dto = (subscriptionsRepository.update as jest.Mock).mock.calls[0][1];

      expect(dto.status).toBe(SubscriptionStatus.PENDING_WITHDRAWAL);
      expect(dto.teardownNotBefore.getTime() - dto.withdrawnAt.getTime()).toBe(graceMs);
    });

    it('keeps the server for the grace period on the public e-mail-code withdrawal path', async () => {
      await service.executeWithdrawal('sub-1');

      const dto = (subscriptionsRepository.update as jest.Mock).mock.calls[0][1];

      expect(dto.teardownNotBefore.getTime() - dto.withdrawnAt.getTime()).toBe(graceMs);
    });

    it('keeps the server for the grace period on an instant cancel', async () => {
      await service.executeInstantCancel('sub-1');

      const dto = (subscriptionsRepository.update as jest.Mock).mock.calls[0][1];

      expect(dto.status).toBe(SubscriptionStatus.PENDING_INSTANT_CANCEL);
      expect(dto.teardownNotBefore.getTime() - dto.instantCanceledAt.getTime()).toBe(graceMs);
    });

    it('refuses instant cancel and withdrawal once the cancellation took effect (grace period, M4)', async () => {
      const effective = {
        id: 'sub-1',
        userId: 'user-1',
        planId: 'plan-1',
        status: SubscriptionStatus.PENDING_CANCEL,
        cancelEffectiveAt: new Date(Date.now() - 60_000),
        teardownNotBefore: new Date(Date.now() + graceMs),
      };

      subscriptionsRepository.findByIdOrThrow = jest.fn().mockResolvedValue(effective);

      await expect(service.executeInstantCancel('sub-1')).rejects.toThrow('SUBSCRIPTION_CANCELLATION_EFFECTIVE');
      await expect(service.instantCancelSubscription('sub-1', 'user-1', { confirmDataTeardown: true })).rejects.toThrow(
        'SUBSCRIPTION_CANCELLATION_EFFECTIVE',
      );
      // Withdrawal is not reachable in that state (the withdrawal policy refuses pending_cancel).
      await expect(service.executeWithdrawal('sub-1')).rejects.toThrow(BadRequestException);
      expect(subscriptionsRepository.update).not.toHaveBeenCalled();
      expect(backordersRepository.cancelPendingForUserPlan).not.toHaveBeenCalled();
    });

    it('still allows instant cancel of a pending cancellation before it takes effect', async () => {
      subscriptionsRepository.findByIdOrThrow = jest.fn().mockResolvedValue({
        id: 'sub-1',
        userId: 'user-1',
        planId: 'plan-1',
        status: SubscriptionStatus.PENDING_CANCEL,
        cancelEffectiveAt: new Date(Date.now() + 86_400_000),
      });

      await service.executeInstantCancel('sub-1');

      expect((subscriptionsRepository.update as jest.Mock).mock.calls[0][1].status).toBe(
        SubscriptionStatus.PENDING_INSTANT_CANCEL,
      );
    });

    it('sets no grace for other stacks', async () => {
      itemsRepository.findBySubscription = jest
        .fn()
        .mockResolvedValue([{ ...loadweaverItems[0], configSnapshot: { service: 'decabill-billing' } }]);

      await service.executeWithdrawal('sub-1');
      await service.executeInstantCancel('sub-1');

      const calls = (subscriptionsRepository.update as jest.Mock).mock.calls;

      expect(calls[0][1]).not.toHaveProperty('teardownNotBefore');
      expect(calls[1][1].teardownNotBefore).toBeNull();
    });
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
    expect(withdrawalRefundService.estimateRefundGross).not.toHaveBeenCalled();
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
      teardownNotBefore: null,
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
      expect(cloudflareDnsService.createARecord).toHaveBeenCalledWith('awesome-armadillo-abc12', '1.2.3.4');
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
      expect(cloudflareDnsService.createARecord).not.toHaveBeenCalled();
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
});
