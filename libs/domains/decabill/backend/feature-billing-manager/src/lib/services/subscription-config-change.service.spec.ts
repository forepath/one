import { BadRequestException } from '@nestjs/common';

import { CONFIG_CHANGE_ERROR_CODES } from '../constants/config-change-error.constants';
import { BillingIntervalType } from '../entities/service-plan.entity';
import { SubscriptionStatus } from '../entities/subscription.entity';

import { AddonModuleRegistryService } from './addon-module-registry.service';
import { AddonRuntimeGuardService } from './addon-runtime-guard.service';
import { PlanInfrastructurePriceService } from './plan-infrastructure-price.service';
import { PricingService } from './pricing.service';
import { SubscriptionConfigChangeService } from './subscription-config-change.service';

const HALF_PERIOD_MS = 15 * 24 * 60 * 60 * 1000;
const SERVER_TYPES = [
  { id: 'cx11', name: 'CX11', cores: 1, memory: 2, disk: 20, priceMonthly: 5 },
  { id: 'cx21', name: 'CX21', cores: 2, memory: 4, disk: 40, priceMonthly: 10 },
  { id: 'cpx11', name: 'CPX11', cores: 2, memory: 2, disk: 40, priceMonthly: 5 },
];

function extractErrorCode(error: unknown): string | undefined {
  const response = (error as BadRequestException).getResponse();

  return typeof response === 'object' && response !== null ? (response as { code?: string }).code : undefined;
}

describe('SubscriptionConfigChangeService', () => {
  const subscriptionsRepository = {
    findByIdOrThrow: jest.fn(),
    compareAndSetStatus: jest.fn(),
  };
  const servicePlansRepository = { findByIdOrThrow: jest.fn() };
  const subscriptionItemsRepository = { findBySubscription: jest.fn() };
  const subscriptionAddonsRepository = { findBySubscriptionId: jest.fn() };
  const addonsRepository = { findByIds: jest.fn() };
  // Child addon graph used by the add expansion and the removal cascade.
  const childLinks = new Map<string, Array<{ addonId: string; mandatory: boolean; dependency?: true }>>();
  let resolverAddons = new Map<string, unknown>();
  let provisioningChildren: Array<{ addonId: string; mandatory: boolean }> = [];
  const addonChildren = {
    childLinksForSelection: jest.fn(async () => provisioningChildren),
    buildChildResolver: jest.fn(async () => ({
      childrenOf: (id: string) => childLinks.get(id) ?? [],
      rawChildrenOf: (id: string) => childLinks.get(id) ?? [],
      addons: resolverAddons,
    })),
  };
  const configChangesRepository = { findLatestForSubscription: jest.fn(), create: jest.fn() };
  const promotionRedemptionsRepository = { findActiveBySubscription: jest.fn() };
  /** The running period of the test subscription is half over. */
  let periodInvoiced = true;
  const chargePeriods = {
    priceChange: jest.fn(async (_subscription: unknown, _plan: unknown, delta: number) => ({
      periodInvoiced,
      adjustmentNet: periodInvoiced ? delta / 2 : -delta / 2,
    })),
  };
  const providerRegistry = { getProvider: jest.fn() };
  const providerCatalogDispatchService = {
    requiresProvisioning: jest.fn((provider: string) => provider === 'hetzner' || provider === 'digital-ocean'),
  };
  const providerServerTypesService = { getServerTypes: jest.fn() };
  const addonService = { providerSupportsAddons: jest.fn() };
  const billingNotificationPublisher = { publishConfigChangeRequested: jest.fn() };
  const billingEmailPublisher = { publishConfigChangeRequested: jest.fn() };
  const planPrices = new PlanInfrastructurePriceService(
    { findOne: jest.fn(async () => null) } as never,
    providerServerTypesService as never,
    {} as never,
  );
  const service = new SubscriptionConfigChangeService(
    subscriptionsRepository as never,
    servicePlansRepository as never,
    subscriptionItemsRepository as never,
    subscriptionAddonsRepository as never,
    addonsRepository as never,
    configChangesRepository as never,
    promotionRedemptionsRepository as never,
    chargePeriods as never,
    providerRegistry as never,
    providerCatalogDispatchService as never,
    providerServerTypesService as never,
    new PricingService(),
    addonService as never,
    billingNotificationPublisher as never,
    billingEmailPublisher as never,
    addonChildren as never,
    planPrices,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    childLinks.clear();
    resolverAddons = new Map();
    provisioningChildren = [];

    subscriptionsRepository.findByIdOrThrow.mockResolvedValue({
      id: 'sub-1',
      userId: 'user-1',
      planId: 'plan-1',
      status: SubscriptionStatus.ACTIVE,
      currentPeriodStart: new Date(Date.now() - HALF_PERIOD_MS),
      currentPeriodEnd: new Date(Date.now() + HALF_PERIOD_MS),
    });
    subscriptionsRepository.compareAndSetStatus.mockResolvedValue(true);
    servicePlansRepository.findByIdOrThrow.mockResolvedValue({
      id: 'plan-1',
      basePrice: '0',
      marginPercent: '0',
      marginFixed: '0',
      billingIntervalType: BillingIntervalType.MONTH,
      billingIntervalValue: 1,
      allowCustomerServerTypeSelection: true,
      allowedServerTypes: ['cx11', 'cx21', 'cpx11'],
      providerConfigDefaults: { allowedAddonIds: ['addon-1'] },
    });
    subscriptionItemsRepository.findBySubscription.mockResolvedValue([
      {
        id: 'item-1',
        provisioningStatus: 'active',
        configSnapshot: { serverType: 'cx11', billingBasePrice: 5 },
        serviceType: { provider: 'hetzner', providerDefaults: {} },
      },
    ]);
    subscriptionAddonsRepository.findBySubscriptionId.mockResolvedValue([]);
    configChangesRepository.findLatestForSubscription.mockResolvedValue(null);
    configChangesRepository.create.mockImplementation(async (dto) => ({
      id: 'change-1',
      appliedSteps: [],
      requestedAt: new Date('2026-01-15T00:00:00.000Z'),
      ...dto,
    }));
    promotionRedemptionsRepository.findActiveBySubscription.mockResolvedValue([]);
    periodInvoiced = true;
    providerRegistry.getProvider.mockReturnValue({
      id: 'hetzner',
      displayName: 'Hetzner',
      supportsAddons: true,
      supportsServerTypeUpgrade: true,
      supportsServerTypeDowngrade: true,
    });
    providerServerTypesService.getServerTypes.mockResolvedValue(SERVER_TYPES);
    addonService.providerSupportsAddons.mockReturnValue(true);
    addonsRepository.findByIds.mockResolvedValue([
      { id: 'addon-1', key: 'backup', isActive: true, compatibleProviders: ['hetzner'] },
    ]);
  });

  it('getEligibility reports the current server type and plan addon offering', async () => {
    subscriptionAddonsRepository.findBySubscriptionId.mockResolvedValue([{ addonId: 'addon-2', status: 'active' }]);

    const eligibility = await service.getEligibility('sub-1', 'user-1');

    expect(eligibility.canRequestChange).toBe(true);
    expect(eligibility.provider).toBe('hetzner');
    expect(eligibility.currentServerType).toBe('cx11');
    expect(eligibility.allowedServerTypes).toEqual(['cx11', 'cx21', 'cpx11']);
    expect(eligibility.availableAddonIds).toEqual(['addon-1']);
    expect(eligibility.activeAddonIds).toEqual(['addon-2']);
  });

  describe('plan that allows every server type', () => {
    beforeEach(() => {
      servicePlansRepository.findByIdOrThrow.mockResolvedValue({
        id: 'plan-1',
        basePrice: '0',
        marginPercent: '0',
        marginFixed: '0',
        billingIntervalType: BillingIntervalType.MONTH,
        billingIntervalValue: 1,
        allowCustomerServerTypeSelection: true,
        allowedServerTypes: [],
        providerConfigDefaults: {},
      });
      providerServerTypesService.getServerTypes.mockResolvedValue([
        { id: 'cx11', priceMonthly: 5, architecture: 'x86' },
        { id: 'cx21', priceMonthly: 10, architecture: 'x86' },
        { id: 'cax21', priceMonthly: 12, architecture: 'arm' },
      ]);
    });

    it('says so instead of sending an empty list only', async () => {
      await expect(service.getEligibility('sub-1', 'user-1')).resolves.toMatchObject({
        allowedServerTypes: [],
        allowsAnyServerType: true,
      });
    });

    it('accepts listed types, but no invented ones and none for another processor', async () => {
      await expect(service.preview('sub-1', 'user-1', { serverType: 'cx21' })).resolves.toBeDefined();
      await expect(service.preview('sub-1', 'user-1', { serverType: 'invented' })).rejects.toThrow();
      await expect(service.preview('sub-1', 'user-1', { serverType: 'cax21' })).rejects.toThrow();
    });
  });

  it('getEligibility excludes addons incompatible with the subscription provider', async () => {
    servicePlansRepository.findByIdOrThrow.mockResolvedValue({
      id: 'plan-1',
      basePrice: '0',
      marginPercent: '0',
      marginFixed: '0',
      billingIntervalType: BillingIntervalType.MONTH,
      billingIntervalValue: 1,
      allowCustomerServerTypeSelection: true,
      allowedServerTypes: ['cx11', 'cx21', 'cpx11'],
      providerConfigDefaults: { allowedAddonIds: ['addon-1', 'addon-do'] },
    });
    addonsRepository.findByIds.mockResolvedValue([
      { id: 'addon-1', key: 'backup', isActive: true, compatibleProviders: ['hetzner'] },
      { id: 'addon-do', key: 'do-only', isActive: true, compatibleProviders: ['digital-ocean'] },
    ]);

    const eligibility = await service.getEligibility('sub-1', 'user-1');

    expect(eligibility.availableAddonIds).toEqual(['addon-1']);
  });

  it('getEligibility prefers configSnapshot.provider over service type primary', async () => {
    subscriptionItemsRepository.findBySubscription.mockResolvedValue([
      {
        id: 'item-1',
        provisioningStatus: 'active',
        configSnapshot: { provider: 'digital-ocean', serverType: 's-1vcpu-1gb', billingBasePrice: 5 },
        serviceType: {
          provider: 'hetzner',
          allowedProviders: ['hetzner', 'digital-ocean'],
          providerDefaults: {},
        },
      },
    ]);

    const eligibility = await service.getEligibility('sub-1', 'user-1');

    expect(eligibility.provider).toBe('digital-ocean');
  });

  it('getEligibility rejects subscriptions that are not active', async () => {
    subscriptionsRepository.findByIdOrThrow.mockResolvedValue({
      id: 'sub-1',
      userId: 'user-1',
      planId: 'plan-1',
      status: SubscriptionStatus.PENDING_CANCEL,
    });

    const eligibility = await service.getEligibility('sub-1', 'user-1');

    expect(eligibility.canRequestChange).toBe(false);
    expect(eligibility.reasonCode).toBe('CONFIG_CHANGE_NOT_ELIGIBLE');
  });

  it('getEligibility rejects while initial server provisioning is still pending', async () => {
    subscriptionItemsRepository.findBySubscription.mockResolvedValue([
      {
        id: 'item-1',
        provisioningStatus: 'pending',
        configSnapshot: { serverType: 'cx11', billingBasePrice: 5 },
        serviceType: { provider: 'hetzner', providerDefaults: {} },
      },
    ]);

    const eligibility = await service.getEligibility('sub-1', 'user-1');

    expect(eligibility.canRequestChange).toBe(false);
    expect(eligibility.reason).toBe('Subscription is still being provisioned');
  });

  it('rejects submit while initial server provisioning is still pending', async () => {
    subscriptionItemsRepository.findBySubscription.mockResolvedValue([
      {
        id: 'item-1',
        provisioningStatus: 'pending',
        configSnapshot: { serverType: 'cx11', billingBasePrice: 5 },
        serviceType: { provider: 'digital-ocean', providerDefaults: {} },
      },
    ]);

    const error = await service.submit('sub-1', 'user-1', { serverType: 'cx21' }).catch((caught) => caught);

    expect(extractErrorCode(error)).toBe('CONFIG_CHANGE_NOT_ELIGIBLE');
    expect(subscriptionsRepository.compareAndSetStatus).not.toHaveBeenCalled();
  });

  it('getEligibility rejects when initial server provisioning failed', async () => {
    subscriptionItemsRepository.findBySubscription.mockResolvedValue([
      {
        id: 'item-1',
        provisioningStatus: 'failed',
        configSnapshot: { serverType: 'cx11', billingBasePrice: 5 },
        serviceType: { provider: 'hetzner', providerDefaults: {} },
      },
    ]);

    const eligibility = await service.getEligibility('sub-1', 'user-1');

    expect(eligibility.canRequestChange).toBe(false);
    expect(eligibility.reason).toBe('Subscription is still being provisioned');
  });

  it('getEligibility allows non-server providers regardless of item provisioningStatus', async () => {
    subscriptionItemsRepository.findBySubscription.mockResolvedValue([
      {
        id: 'item-1',
        provisioningStatus: 'pending',
        configSnapshot: {},
        serviceType: { provider: 'manual', providerDefaults: {} },
      },
    ]);

    const eligibility = await service.getEligibility('sub-1', 'user-1');

    expect(eligibility.canRequestChange).toBe(true);
  });

  it('rejects requests for subscriptions that are not active', async () => {
    subscriptionsRepository.findByIdOrThrow.mockResolvedValue({
      id: 'sub-1',
      userId: 'user-1',
      planId: 'plan-1',
      status: SubscriptionStatus.PENDING_WITHDRAWAL,
    });

    const error = await service.submit('sub-1', 'user-1', { serverType: 'cx21' }).catch((caught) => caught);

    expect(extractErrorCode(error)).toBe('CONFIG_CHANGE_NOT_ELIGIBLE');
    expect(subscriptionsRepository.compareAndSetStatus).not.toHaveBeenCalled();
  });

  it('rejects requests while another change is still in flight', async () => {
    configChangesRepository.findLatestForSubscription.mockResolvedValue({ id: 'change-0', status: 'processing' });

    const error = await service.submit('sub-1', 'user-1', { serverType: 'cx21' }).catch((caught) => caught);

    expect(extractErrorCode(error)).toBe('CONFIG_CHANGE_NOT_ELIGIBLE');
  });

  it('rejects a change that does not change anything', async () => {
    const error = await service.preview('sub-1', 'user-1', { serverType: 'cx11' }).catch((caught) => caught);

    expect(extractErrorCode(error)).toBe('CONFIG_CHANGE_NOOP');
  });

  it('rejects lateral server type moves at the same price', async () => {
    const error = await service.preview('sub-1', 'user-1', { serverType: 'cpx11' }).catch((caught) => caught);

    expect(extractErrorCode(error)).toBe('CONFIG_CHANGE_SERVER_TYPE_LATERAL_UNSUPPORTED');
  });

  it('rejects upgrades when the provider does not support them', async () => {
    providerRegistry.getProvider.mockReturnValue({
      id: 'hetzner',
      displayName: 'Hetzner',
      supportsServerTypeUpgrade: false,
      supportsServerTypeDowngrade: true,
    });

    const error = await service.preview('sub-1', 'user-1', { serverType: 'cx21' }).catch((caught) => caught);

    expect(extractErrorCode(error)).toBe('CONFIG_CHANGE_SERVER_TYPE_UNSUPPORTED');
  });

  it('rejects server types that the plan does not offer', async () => {
    const error = await service.preview('sub-1', 'user-1', { serverType: 'cx41' }).catch((caught) => caught);

    expect(extractErrorCode(error)).toBe('CONFIG_CHANGE_SERVER_TYPE_UNSUPPORTED');
  });

  it('rejects addon config edits for addons that are not being added', async () => {
    const error = await service
      .preview('sub-1', 'user-1', { serverType: 'cx21', addonConfigs: { 'addon-9': { TOKEN: 'x' } } })
      .catch((caught) => caught);

    expect(extractErrorCode(error)).toBe('CONFIG_CHANGE_ADDON_CONFIG_IMMUTABLE');
  });

  it('rejects addons that the plan does not offer', async () => {
    const error = await service.preview('sub-1', 'user-1', { addAddonIds: ['addon-9'] }).catch((caught) => caught);

    expect(extractErrorCode(error)).toBe('CONFIG_CHANGE_ADDON_INVALID');
  });

  it('rejects removing an addon that is not active on the subscription', async () => {
    const error = await service.preview('sub-1', 'user-1', { removeAddonIds: ['addon-1'] }).catch((caught) => caught);

    expect(extractErrorCode(error)).toBe('CONFIG_CHANGE_ADDON_INVALID');
  });

  it('previews adding an addon and includes addon notes in the disclaimer', async () => {
    addonsRepository.findByIds.mockResolvedValue([
      {
        id: 'addon-1',
        key: 'backup',
        name: 'Backup',
        isActive: true,
        compatibleProviders: ['hetzner'],
        basePrice: '2',
        priceIntervalType: BillingIntervalType.MONTH,
        priceIntervalValue: 1,
      },
    ]);

    const preview = await service.preview('sub-1', 'user-1', { addAddonIds: ['addon-1'] });

    expect(preview.amounts.newPeriodNet).toBeGreaterThan(preview.amounts.currentPeriodNet);
    expect(preview.disclaimer.notes.some((note) => note.includes('addon(s) will be provisioned'))).toBe(true);
  });

  it('previews removing an active addon', async () => {
    subscriptionAddonsRepository.findBySubscriptionId.mockResolvedValue([
      {
        id: 'sub-addon-1',
        addonId: 'addon-1',
        status: 'active',
        unitPriceSnapshot: '2',
      },
    ]);

    const preview = await service.preview('sub-1', 'user-1', { removeAddonIds: ['addon-1'] });

    expect(preview.amounts.newPeriodNet).toBeLessThan(preview.amounts.currentPeriodNet);
    expect(preview.disclaimer.notes.some((note) => note.includes('addon(s) will be removed'))).toBe(true);
  });

  it('rejects adding an addon that is already active', async () => {
    subscriptionAddonsRepository.findBySubscriptionId.mockResolvedValue([
      { id: 'sub-addon-1', addonId: 'addon-1', status: 'active', unitPriceSnapshot: '2' },
    ]);

    const error = await service.preview('sub-1', 'user-1', { addAddonIds: ['addon-1'] }).catch((caught) => caught);

    expect(extractErrorCode(error)).toBe('CONFIG_CHANGE_ADDON_INVALID');
  });

  it('rejects addons when the provider does not support them', async () => {
    addonService.providerSupportsAddons.mockReturnValue(false);

    const error = await service.preview('sub-1', 'user-1', { addAddonIds: ['addon-1'] }).catch((caught) => caught);

    expect(extractErrorCode(error)).toBe('CONFIG_CHANGE_ADDON_INVALID');
  });

  it('rejects inactive or incompatible addons', async () => {
    addonsRepository.findByIds
      .mockResolvedValueOnce([
        {
          id: 'addon-1',
          key: 'backup',
          isActive: false,
          compatibleProviders: ['hetzner'],
          basePrice: '2',
          priceIntervalType: BillingIntervalType.MONTH,
          priceIntervalValue: 1,
        },
      ])
      .mockResolvedValueOnce([
        {
          id: 'addon-1',
          key: 'backup',
          isActive: false,
          compatibleProviders: ['hetzner'],
          basePrice: '2',
          priceIntervalType: BillingIntervalType.MONTH,
          priceIntervalValue: 1,
        },
      ]);

    const inactive = await service.preview('sub-1', 'user-1', { addAddonIds: ['addon-1'] }).catch((caught) => caught);

    expect(extractErrorCode(inactive)).toBe('CONFIG_CHANGE_ADDON_INVALID');

    addonsRepository.findByIds
      .mockResolvedValueOnce([
        {
          id: 'addon-1',
          key: 'backup',
          isActive: true,
          compatibleProviders: ['digital-ocean'],
          basePrice: '2',
          priceIntervalType: BillingIntervalType.MONTH,
          priceIntervalValue: 1,
        },
      ])
      .mockResolvedValueOnce([
        {
          id: 'addon-1',
          key: 'backup',
          isActive: true,
          compatibleProviders: ['digital-ocean'],
          basePrice: '2',
          priceIntervalType: BillingIntervalType.MONTH,
          priceIntervalValue: 1,
        },
      ]);

    const incompatible = await service
      .preview('sub-1', 'user-1', { addAddonIds: ['addon-1'] })
      .catch((caught) => caught);

    expect(extractErrorCode(incompatible)).toBe('CONFIG_CHANGE_ADDON_INVALID');
  });

  it('submits an addon addition with requested payload fields', async () => {
    addonsRepository.findByIds.mockResolvedValue([
      {
        id: 'addon-1',
        key: 'backup',
        name: 'Backup',
        isActive: true,
        compatibleProviders: [],
        basePrice: '2',
        priceIntervalType: BillingIntervalType.MONTH,
        priceIntervalValue: 1,
      },
    ]);

    const response = await service.submit('sub-1', 'user-1', {
      addAddonIds: ['addon-1'],
      addonConfigs: { 'addon-1': { TOKEN: 'x' } },
    });

    expect(response.id).toBe('change-1');
    expect(configChangesRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        requestedPayload: expect.objectContaining({
          addAddonIds: ['addon-1'],
          addonConfigs: { 'addon-1': { TOKEN: 'x' } },
        }),
      }),
    );
  });

  it('refuses unknown add-on settings, and missing ones once the change is submitted', async () => {
    addonsRepository.findByIds.mockResolvedValue([
      {
        id: 'addon-1',
        key: 'backup',
        name: 'Backup',
        isActive: true,
        compatibleProviders: [],
        configSchema: { environmentVariables: [{ key: 'TOKEN', label: 'Token', showInOrderForm: true }] },
        basePrice: '2',
        priceIntervalType: BillingIntervalType.MONTH,
        priceIntervalValue: 1,
      },
    ]);

    await expect(service.preview('sub-1', 'user-1', { addAddonIds: ['addon-1'] })).resolves.toBeDefined();
    await expect(
      service.preview('sub-1', 'user-1', { addAddonIds: ['addon-1'], addonConfigs: { 'addon-1': { OTHER: 'x' } } }),
    ).rejects.toThrow('Unknown addon config key');
    await expect(service.submit('sub-1', 'user-1', { addAddonIds: ['addon-1'] })).rejects.toThrow('Missing required');
    expect(configChangesRepository.create).not.toHaveBeenCalled();
  });

  it('previews an arrear upgrade as a credit for the time used at the old price', async () => {
    periodInvoiced = false;
    const preview = await service.preview('sub-1', 'user-1', { serverType: 'cx21' });

    expect(preview.amounts.currentPeriodNet).toBe(5);
    expect(preview.amounts.newPeriodNet).toBe(10);
    expect(preview.amounts.periodDeltaNet).toBe(5);
    // The whole period is charged at the new price later: the used half is corrected by the difference.
    expect(preview.amounts.remainingPeriodRatio).toBeCloseTo(0.5, 2);
    expect(preview.amounts.immediateAdjustmentNet).toBeCloseTo(-2.5, 2);
    expect(preview.disclaimer.kind).toBe('credit');
  });

  it('previews an advance upgrade as a prorated remaining-period charge when already invoiced', async () => {
    servicePlansRepository.findByIdOrThrow.mockResolvedValue({
      id: 'plan-1',
      basePrice: '0',
      marginPercent: '0',
      marginFixed: '0',
      billingIntervalType: BillingIntervalType.MONTH,
      billingIntervalValue: 1,
      billInAdvance: true,
      autoRecalculatePriceDaily: false,
      allowCustomerServerTypeSelection: true,
      allowedServerTypes: ['cx11', 'cx21', 'cpx11'],
      providerConfigDefaults: { allowedAddonIds: ['addon-1'] },
    });

    const preview = await service.preview('sub-1', 'user-1', { serverType: 'cx21' });

    expect(preview.amounts.periodDeltaNet).toBe(5);
    expect(preview.amounts.immediateAdjustmentNet).toBeCloseTo(2.5, 2);
    expect(preview.disclaimer.kind).toBe('charge');
  });

  it('previews an advance upgrade with an unbilled period as an elapsed delta credit', async () => {
    servicePlansRepository.findByIdOrThrow.mockResolvedValue({
      id: 'plan-1',
      basePrice: '0',
      marginPercent: '0',
      marginFixed: '0',
      billingIntervalType: BillingIntervalType.MONTH,
      billingIntervalValue: 1,
      billInAdvance: true,
      autoRecalculatePriceDaily: false,
      allowCustomerServerTypeSelection: true,
      allowedServerTypes: ['cx11', 'cx21', 'cpx11'],
      providerConfigDefaults: { allowedAddonIds: ['addon-1'] },
    });
    periodInvoiced = false;

    const preview = await service.preview('sub-1', 'user-1', { serverType: 'cx21' });

    expect(preview.amounts.periodDeltaNet).toBe(5);
    // Elapsed share of the upgrade delta is credited because the pending invoice uses the new price.
    expect(preview.amounts.immediateAdjustmentNet).toBeCloseTo(-2.5, 2);
    // Pending period (new) + elapsed credit equals old×elapsed + new×remaining.
    const elapsed = 1 - preview.amounts.remainingPeriodRatio;

    expect(preview.amounts.newPeriodNet + preview.amounts.immediateAdjustmentNet).toBeCloseTo(
      preview.amounts.currentPeriodNet * elapsed + preview.amounts.newPeriodNet * preview.amounts.remainingPeriodRatio,
      2,
    );
    expect(preview.disclaimer.kind).toBe('credit');
  });

  it('previews an arrear downgrade as a charge for the time used at the old price', async () => {
    periodInvoiced = false;
    subscriptionItemsRepository.findBySubscription.mockResolvedValue([
      {
        id: 'item-1',
        provisioningStatus: 'active',
        configSnapshot: { serverType: 'cx21', billingBasePrice: 10 },
        serviceType: { provider: 'hetzner', providerDefaults: {} },
      },
    ]);

    const preview = await service.preview('sub-1', 'user-1', { serverType: 'cx11' });

    expect(preview.amounts.periodDeltaNet).toBe(-5);
    expect(preview.amounts.immediateAdjustmentNet).toBeCloseTo(2.5, 2);
    expect(preview.disclaimer.kind).toBe('charge');
  });

  it('submit claims the subscription, records the change, and notifies', async () => {
    const response = await service.submit('sub-1', 'user-1', { serverType: 'cx21' });

    expect(subscriptionsRepository.compareAndSetStatus).toHaveBeenCalledWith(
      'sub-1',
      SubscriptionStatus.ACTIVE,
      SubscriptionStatus.PENDING_CONFIG_CHANGE,
    );
    expect(configChangesRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        subscriptionId: 'sub-1',
        status: 'pending',
        requestedPayload: { serverType: 'cx21' },
      }),
    );
    expect(billingNotificationPublisher.publishConfigChangeRequested).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'sub-1' }),
      expect.objectContaining({ id: 'plan-1' }),
      { configChangeId: 'change-1' },
    );
    expect(response).toEqual(
      expect.objectContaining({ id: 'change-1', status: 'pending', appliedSteps: [], billingOutcome: null }),
    );
  });

  it('submit fails when the subscription left the active state between validation and claim', async () => {
    subscriptionsRepository.compareAndSetStatus.mockResolvedValue(false);

    const error = await service.submit('sub-1', 'user-1', { serverType: 'cx21' }).catch((caught) => caught);

    expect(extractErrorCode(error)).toBe('CONFIG_CHANGE_NOT_ELIGIBLE');
    expect(configChangesRepository.create).not.toHaveBeenCalled();
  });

  it('submit releases the claim when persisting the change fails', async () => {
    configChangesRepository.create.mockRejectedValue(new Error('db down'));

    await expect(service.submit('sub-1', 'user-1', { serverType: 'cx21' })).rejects.toThrow('db down');
    expect(subscriptionsRepository.compareAndSetStatus).toHaveBeenLastCalledWith(
      'sub-1',
      SubscriptionStatus.PENDING_CONFIG_CHANGE,
      SubscriptionStatus.ACTIVE,
    );
  });

  it('rejects subscriptions owned by another user', async () => {
    await expect(service.getEligibility('sub-1', 'other-user')).rejects.toThrow(BadRequestException);
  });

  it('previews in EUR regardless of BILLING_DEFAULT_CURRENCY for EUR subscriptions', async () => {
    const previous = process.env.BILLING_DEFAULT_CURRENCY;

    process.env.BILLING_DEFAULT_CURRENCY = 'USD';

    try {
      const preview = await service.preview('sub-1', 'user-1', { serverType: 'cx21' });

      expect(preview.amounts.currency).toBe('EUR');
      expect(preview.amounts.newPeriodNet).toBe(10);
    } finally {
      if (previous === undefined) {
        delete process.env.BILLING_DEFAULT_CURRENCY;
      } else {
        process.env.BILLING_DEFAULT_CURRENCY = previous;
      }
    }
  });

  it('previews non-EUR subscriptions in their currency (frozen plan price, addon in the currency)', async () => {
    const planPeriodNet = jest
      .fn()
      .mockImplementation(async ({ eurBase }: { eurBase: number }) => Math.round(eurBase * 1.1 * 100) / 100);
    const addonPeriodPriceAtRate = jest.fn().mockResolvedValue(2.2);
    const addonRateFor = jest.fn().mockResolvedValue({ rate: 1.2, rateDate: '2026-03-14', frozen: true });
    const usdService = new SubscriptionConfigChangeService(
      subscriptionsRepository as never,
      servicePlansRepository as never,
      subscriptionItemsRepository as never,
      subscriptionAddonsRepository as never,
      addonsRepository as never,
      configChangesRepository as never,
      promotionRedemptionsRepository as never,
      chargePeriods as never,
      providerRegistry as never,
      providerCatalogDispatchService as never,
      providerServerTypesService as never,
      new PricingService(),
      addonService as never,
      billingNotificationPublisher as never,
      billingEmailPublisher as never,
      addonChildren as never,
      planPrices,
      { planPeriodNet, addonPeriodPriceAtRate, addonRateFor } as never,
    );

    subscriptionsRepository.findByIdOrThrow.mockResolvedValue({
      id: 'sub-1',
      userId: 'user-1',
      planId: 'plan-1',
      currency: 'USD',
      status: SubscriptionStatus.ACTIVE,
      currentPeriodStart: new Date(Date.now() - HALF_PERIOD_MS),
      currentPeriodEnd: new Date(Date.now() + HALF_PERIOD_MS),
    });
    addonsRepository.findByIds.mockResolvedValue([
      {
        id: 'addon-1',
        key: 'backup',
        name: 'Backup',
        isActive: true,
        compatibleProviders: ['hetzner'],
        basePrice: '2',
        priceIntervalType: BillingIntervalType.MONTH,
        priceIntervalValue: 1,
      },
    ]);

    const preview = await usdService.preview('sub-1', 'user-1', { serverType: 'cx21', addAddonIds: ['addon-1'] });

    expect(preview.amounts.currency).toBe('USD');
    expect(preview.amounts.currentPeriodNet).toBe(5.5);
    // 10 × 1.1 + 2.20 (addon).
    expect(preview.amounts.newPeriodNet).toBe(13.2);
    expect(preview.amounts.periodDeltaNet).toBe(7.7);
    expect(planPeriodNet).toHaveBeenCalledWith(expect.objectContaining({ currency: 'USD', eurBase: 10 }));
    expect(addonPeriodPriceAtRate).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'addon-1' }),
      expect.anything(),
      'USD',
      1.2,
    );

    // Submit freezes the rate on the change so provisioning prices the addon exactly like this preview.
    await usdService.submit('sub-1', 'user-1', { addAddonIds: ['addon-1'] });

    expect(configChangesRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        requestedPayload: {
          addAddonIds: ['addon-1'],
          addonCurrencyRate: { currency: 'USD', rate: 1.2, rateDate: '2026-03-14' },
        },
      }),
    );

    // A snapshot with a frozen rate needs nothing on the change.
    addonRateFor.mockResolvedValue({ rate: 1.1, rateDate: '2026-03-01', frozen: false });
    configChangesRepository.create.mockClear();

    await usdService.submit('sub-1', 'user-1', { addAddonIds: ['addon-1'] });

    expect(configChangesRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({ requestedPayload: { addAddonIds: ['addon-1'] } }),
    );
  });

  describe('OS image compatibility', () => {
    const osAddons = [
      {
        id: 'addon-1',
        key: 'backup',
        name: 'Backup',
        isActive: true,
        compatibleProviders: ['hetzner'],
        compatibleOsImages: ['ubuntu>=24.04'],
        basePrice: '2',
        priceIntervalType: BillingIntervalType.MONTH,
        priceIntervalValue: 1,
      },
      {
        id: 'addon-deb',
        key: 'debian-tools',
        name: 'Debian tools',
        isActive: true,
        compatibleProviders: ['hetzner'],
        compatibleOsImages: ['debian-*'],
        basePrice: '2',
        priceIntervalType: BillingIntervalType.MONTH,
        priceIntervalValue: 1,
      },
      {
        id: 'addon-any',
        key: 'any',
        name: 'Any',
        isActive: true,
        compatibleProviders: ['hetzner'],
        compatibleOsImages: [],
        basePrice: '2',
        priceIntervalType: BillingIntervalType.MONTH,
        priceIntervalValue: 1,
      },
    ];

    function serverWithImage(osImage?: string) {
      subscriptionItemsRepository.findBySubscription.mockResolvedValue([
        {
          id: 'item-1',
          provisioningStatus: 'active',
          configSnapshot: { serverType: 'cx11', billingBasePrice: 5, ...(osImage ? { osImage } : {}) },
          serviceType: { provider: 'hetzner', providerDefaults: {} },
        },
      ]);
    }

    beforeEach(() => {
      servicePlansRepository.findByIdOrThrow.mockResolvedValue({
        id: 'plan-1',
        basePrice: '0',
        marginPercent: '0',
        marginFixed: '0',
        billingIntervalType: BillingIntervalType.MONTH,
        billingIntervalValue: 1,
        allowCustomerServerTypeSelection: true,
        allowedServerTypes: ['cx11', 'cx21', 'cpx11'],
        providerConfigDefaults: { allowedAddonIds: ['addon-1', 'addon-deb', 'addon-any'] },
      });
      addonsRepository.findByIds.mockImplementation(async (ids: string[]) =>
        osAddons.filter((addon) => ids.includes(addon.id)),
      );
    });

    it('getEligibility excludes addons incompatible with the server image and exposes it', async () => {
      serverWithImage('Ubuntu-24.04');

      const eligibility = await service.getEligibility('sub-1', 'user-1');

      expect(eligibility.currentOsImage).toBe('ubuntu-24.04');
      expect(eligibility.availableAddonIds).toEqual(['addon-1', 'addon-any']);
    });

    it('getEligibility offers every addon when the server image is unknown', async () => {
      serverWithImage();

      const eligibility = await service.getEligibility('sub-1', 'user-1');

      expect(eligibility).not.toHaveProperty('currentOsImage');
      expect(eligibility.availableAddonIds).toEqual(['addon-1', 'addon-deb', 'addon-any']);
    });

    it('rejects adding an addon incompatible with the server image', async () => {
      serverWithImage('ubuntu-24.04');

      const error = await service.preview('sub-1', 'user-1', { addAddonIds: ['addon-deb'] }).catch((caught) => caught);

      expect(extractErrorCode(error)).toBe('CONFIG_CHANGE_ADDON_INVALID');
      expect(JSON.stringify(error.getResponse())).toContain("not compatible with the server's operating system");
    });

    it('allows adding a compatible addon', async () => {
      serverWithImage('ubuntu-24.04');

      const preview = await service.preview('sub-1', 'user-1', { addAddonIds: ['addon-1'] });

      expect(preview.amounts.newPeriodNet).toBeGreaterThan(preview.amounts.currentPeriodNet);
    });
  });

  describe('child addons', () => {
    const activeRow = (addonId: string) => ({
      id: `sub-${addonId}`,
      addonId,
      status: 'active',
      unitPriceSnapshot: '1',
    });

    it('getEligibility reports the provisioning option children', async () => {
      provisioningChildren = [{ addonId: 'addon-cm', mandatory: true }];

      const eligibility = await service.getEligibility('sub-1', 'user-1');

      expect(eligibility.provisioningChildAddons).toEqual([{ addonId: 'addon-cm', mandatory: true }]);
    });

    it('adds mandatory children of an added addon even when the plan does not list them', async () => {
      childLinks.set('addon-1', [{ addonId: 'addon-child', mandatory: true }]);
      addonsRepository.findByIds.mockResolvedValue([
        { id: 'addon-child', key: 'child', isActive: true, compatibleProviders: [], basePrice: '1' },
        { id: 'addon-1', key: 'parent', isActive: true, compatibleProviders: [], basePrice: '2' },
      ]);

      await service.submit('sub-1', 'user-1', { addAddonIds: ['addon-1'] });

      expect(configChangesRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          requestedPayload: expect.objectContaining({ addAddonIds: ['addon-1', 'addon-child'] }),
        }),
      );
    });

    it('cascades mandatory children when their parent is removed', async () => {
      childLinks.set('addon-1', [{ addonId: 'addon-child', mandatory: true }]);
      subscriptionAddonsRepository.findBySubscriptionId.mockResolvedValue([
        activeRow('addon-1'),
        activeRow('addon-child'),
      ]);

      await service.submit('sub-1', 'user-1', { removeAddonIds: ['addon-1'] });

      expect(configChangesRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          requestedPayload: expect.objectContaining({ removeAddonIds: ['addon-1', 'addon-child'] }),
        }),
      );
    });

    it('keeps a child that another active parent still requires', async () => {
      childLinks.set('addon-1', [{ addonId: 'addon-child', mandatory: true }]);
      childLinks.set('addon-2', [{ addonId: 'addon-child', mandatory: true }]);
      subscriptionAddonsRepository.findBySubscriptionId.mockResolvedValue([
        activeRow('addon-1'),
        activeRow('addon-2'),
        activeRow('addon-child'),
      ]);

      await service.submit('sub-1', 'user-1', { removeAddonIds: ['addon-1'] });

      expect(configChangesRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({ requestedPayload: expect.objectContaining({ removeAddonIds: ['addon-1'] }) }),
      );
    });

    it('rejects removing a child its active parent requires', async () => {
      childLinks.set('addon-1', [{ addonId: 'addon-child', mandatory: true }]);
      subscriptionAddonsRepository.findBySubscriptionId.mockResolvedValue([
        activeRow('addon-1'),
        activeRow('addon-child'),
      ]);

      const error = await service
        .submit('sub-1', 'user-1', { removeAddonIds: ['addon-child'] })
        .catch((caught) => caught);

      expect(error.getResponse()).toEqual(expect.objectContaining({ code: CONFIG_CHANGE_ERROR_CODES.ADDON_REQUIRED }));
    });

    it('rejects removing a mandatory child of the provisioning option', async () => {
      provisioningChildren = [{ addonId: 'addon-cm', mandatory: true }];
      subscriptionAddonsRepository.findBySubscriptionId.mockResolvedValue([activeRow('addon-cm')]);

      const error = await service.submit('sub-1', 'user-1', { removeAddonIds: ['addon-cm'] }).catch((caught) => caught);

      expect(error.getResponse()).toEqual(expect.objectContaining({ code: CONFIG_CHANGE_ERROR_CODES.ADDON_REQUIRED }));
    });

    it('allows removing an optional child of the provisioning option', async () => {
      provisioningChildren = [{ addonId: 'addon-cm', mandatory: false }];
      subscriptionAddonsRepository.findBySubscriptionId.mockResolvedValue([activeRow('addon-cm')]);

      await service.submit('sub-1', 'user-1', { removeAddonIds: ['addon-cm'] });

      expect(configChangesRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({ requestedPayload: expect.objectContaining({ removeAddonIds: ['addon-cm'] }) }),
      );
    });
  });

  describe('required modules and runtime guards', () => {
    const IC = {
      id: 'addon-ic',
      key: 'interconnect',
      name: 'Interconnect',
      implementationType: 'module',
      moduleKey: 'interconnect',
      isActive: true,
      compatibleProviders: [],
      basePrice: '2',
    };
    const NM = {
      id: 'addon-nm',
      key: 'network-manager',
      name: 'Network',
      implementationType: 'module',
      moduleKey: 'network-manager',
      isActive: true,
      compatibleProviders: [],
      basePrice: '0',
    };
    const row = (addon: typeof IC) => ({
      id: `row-${addon.id}`,
      addonId: addon.id,
      addon,
      status: 'active',
      unitPriceSnapshot: '1',
      addonNameSnapshot: addon.name,
    });
    let registry: AddonModuleRegistryService;
    let guarded: SubscriptionConfigChangeService;

    beforeEach(() => {
      registry = new AddonModuleRegistryService();
      registry.register({
        key: 'network-manager',
        displayName: 'Network',
        provision: async () => undefined,
        teardown: async () => undefined,
      });
      registry.register({
        key: 'interconnect',
        displayName: 'Interconnect',
        requiredModules: [{ moduleKey: 'network-manager' }],
        provision: async () => undefined,
        teardown: async () => undefined,
      });
      guarded = new SubscriptionConfigChangeService(
        subscriptionsRepository as never,
        servicePlansRepository as never,
        subscriptionItemsRepository as never,
        subscriptionAddonsRepository as never,
        addonsRepository as never,
        configChangesRepository as never,
        promotionRedemptionsRepository as never,
        chargePeriods as never,
        providerRegistry as never,
        providerCatalogDispatchService as never,
        providerServerTypesService as never,
        new PricingService(),
        addonService as never,
        billingNotificationPublisher as never,
        billingEmailPublisher as never,
        addonChildren as never,
        planPrices,
        undefined,
        new AddonRuntimeGuardService(registry),
      );
      childLinks.set(IC.id, [{ addonId: NM.id, mandatory: true, dependency: true }]);
      resolverAddons.set(IC.id, IC);
      resolverAddons.set(NM.id, NM);
      servicePlansRepository.findByIdOrThrow.mockResolvedValue({
        id: 'plan-1',
        basePrice: '0',
        marginPercent: '0',
        marginFixed: '0',
        billingIntervalType: BillingIntervalType.MONTH,
        billingIntervalValue: 1,
        providerConfigDefaults: { allowedAddonIds: [IC.id, NM.id] },
      });
    });

    it('adds the required module first and never removes it with the dependent', async () => {
      addonsRepository.findByIds.mockResolvedValue([IC, NM]);

      await guarded.submit('sub-1', 'user-1', { addAddonIds: [IC.id] });

      expect(configChangesRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({ requestedPayload: expect.objectContaining({ addAddonIds: [NM.id, IC.id] }) }),
      );

      configChangesRepository.create.mockClear();
      subscriptionAddonsRepository.findBySubscriptionId.mockResolvedValue([row(IC), row(NM)]);

      await guarded.submit('sub-1', 'user-1', { removeAddonIds: [IC.id] });

      expect(configChangesRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({ requestedPayload: expect.objectContaining({ removeAddonIds: [IC.id] }) }),
      );
    });

    it('does not add the required module again when another add-on of the module is active', async () => {
      const otherNm = { ...NM, id: 'addon-nm-custom' };

      subscriptionAddonsRepository.findBySubscriptionId.mockResolvedValue([row(otherNm)]);
      addonsRepository.findByIds.mockResolvedValue([IC]);

      await guarded.submit('sub-1', 'user-1', { addAddonIds: [IC.id] });

      expect(configChangesRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({ requestedPayload: expect.objectContaining({ addAddonIds: [IC.id] }) }),
      );
    });

    it('rejects removing the required module while the dependent stays, naming the dependent', async () => {
      subscriptionAddonsRepository.findBySubscriptionId.mockResolvedValue([row(IC), row(NM)]);

      const error = await guarded.submit('sub-1', 'user-1', { removeAddonIds: [NM.id] }).catch((caught) => caught);

      expect(error.getResponse()).toEqual(
        expect.objectContaining({
          code: CONFIG_CHANGE_ERROR_CODES.ADDON_REQUIRED,
          message: 'Network is required by Interconnect and cannot be removed while it stays active',
        }),
      );
    });

    it('removes dependents before the modules they require when both are removed', async () => {
      subscriptionAddonsRepository.findBySubscriptionId.mockResolvedValue([row(NM), row(IC)]);

      await guarded.submit('sub-1', 'user-1', { removeAddonIds: [NM.id, IC.id] });

      expect(configChangesRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({ requestedPayload: expect.objectContaining({ removeAddonIds: [IC.id, NM.id] }) }),
      );
    });

    it('refuses a dependent whose required module is not part of the change', async () => {
      childLinks.delete(IC.id);
      addonsRepository.findByIds.mockResolvedValue([IC]);

      const error = await guarded.submit('sub-1', 'user-1', { addAddonIds: [IC.id] }).catch((caught) => caught);

      expect(error.getResponse()).toEqual(
        expect.objectContaining({ code: CONFIG_CHANGE_ERROR_CODES.ADDON_GUARD_REFUSED }),
      );
    });

    it('surfaces module guard refusals and lists locked add-ons in the eligibility', async () => {
      registry.register({
        key: 'network-manager',
        displayName: 'Network',
        guards: { canDeactivate: async () => ({ allowed: false, code: 'nm.busy', message: 'A change is running' }) },
        provision: async () => undefined,
        teardown: async () => undefined,
      });
      subscriptionAddonsRepository.findBySubscriptionId.mockResolvedValue([row(IC), row(NM)]);

      const eligibility = await guarded.getEligibility('sub-1', 'user-1');

      expect(eligibility.lockedAddons).toEqual([
        {
          addonId: NM.id,
          code: CONFIG_CHANGE_ERROR_CODES.ADDON_REQUIRED,
          reason: 'Network is required by Interconnect and cannot be removed while it stays active',
        },
      ]);

      const error = await guarded
        .submit('sub-1', 'user-1', { removeAddonIds: [IC.id, NM.id] })
        .catch((caught) => caught);

      expect(error.getResponse()).toEqual(
        expect.objectContaining({
          code: CONFIG_CHANGE_ERROR_CODES.ADDON_GUARD_REFUSED,
          message: 'A change is running',
        }),
      );
    });
  });
});
