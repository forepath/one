import { BadRequestException } from '@nestjs/common';

import { BackorderStatus } from '../entities/backorder.entity';
import { BackordersRepository } from '../repositories/backorders.repository';

import { BackorderService } from './backorder.service';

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

describe('BackorderService cancel', () => {
  const backordersRepository = {
    findByIdOrThrow: jest.fn(),
    update: jest.fn(),
  } as unknown as BackordersRepository;
  const service = new BackorderService(
    backordersRepository,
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
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {
      requiresProvisioning: jest.fn().mockReturnValue(false),
      supportsOsImageSelection: jest.fn().mockReturnValue(false),
    } as never,
    { getProvider: jest.fn() } as never,
    { assertServerTypeOffered: jest.fn(), monthlyBase: jest.fn().mockResolvedValue(null) } as never,
  );

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('cancels pending backorders', async () => {
    backordersRepository.findByIdOrThrow = jest.fn().mockResolvedValue({ id: 'bo-1', status: BackorderStatus.PENDING });
    backordersRepository.update = jest.fn().mockResolvedValue({ id: 'bo-1', status: BackorderStatus.CANCELLED });

    const result = await service.cancel('bo-1');

    expect(result.status).toBe(BackorderStatus.CANCELLED);
  });

  it('cancels failed backorders (they are never retried again)', async () => {
    backordersRepository.findByIdOrThrow = jest.fn().mockResolvedValue({ id: 'bo-1', status: BackorderStatus.FAILED });
    backordersRepository.update = jest.fn().mockResolvedValue({ id: 'bo-1', status: BackorderStatus.CANCELLED });

    await expect(service.cancel('bo-1')).resolves.toEqual(
      expect.objectContaining({ status: BackorderStatus.CANCELLED }),
    );
  });

  it('rejects cancelling fulfilled backorders', async () => {
    backordersRepository.findByIdOrThrow = jest
      .fn()
      .mockResolvedValue({ id: 'bo-1', status: BackorderStatus.FULFILLED });

    await expect(service.cancel('bo-1')).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('BackorderService retry guard', () => {
  const backordersRepository = {
    findByIdOrThrow: jest.fn(),
    update: jest.fn(),
  } as unknown as BackordersRepository;
  const servicePlansRepository = {
    findByIdOrThrow: jest.fn(),
  } as unknown as never;
  const provisioningService = {
    provision: jest.fn(),
  } as unknown as never;
  const service = new BackorderService(
    backordersRepository,
    {} as never,
    servicePlansRepository,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    provisioningService,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {
      requiresProvisioning: jest.fn().mockReturnValue(false),
      supportsOsImageSelection: jest.fn().mockReturnValue(false),
    } as never,
    { getProvider: jest.fn() } as never,
    { assertServerTypeOffered: jest.fn(), monthlyBase: jest.fn().mockResolvedValue(null) } as never,
  );

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('skips provisioning for a cancelled backorder', async () => {
    backordersRepository.findByIdOrThrow = jest
      .fn()
      .mockResolvedValue({ id: 'bo-1', status: BackorderStatus.CANCELLED });

    const result = await service.retry('bo-1');

    expect(result.status).toBe(BackorderStatus.CANCELLED);
    expect((servicePlansRepository as { findByIdOrThrow: jest.Mock }).findByIdOrThrow).not.toHaveBeenCalled();
    expect((provisioningService as { provision: jest.Mock }).provision).not.toHaveBeenCalled();
  });
});

describe('BackorderService server type validation', () => {
  const backordersRepository = {
    findByIdOrThrow: jest.fn(),
    update: jest.fn(),
    claimForFulfilment: jest.fn(),
    releaseFulfilmentClaim: jest.fn(),
  } as unknown as BackordersRepository;
  const servicePlansRepository = {
    findByIdOrThrow: jest.fn(),
  } as unknown as never;
  const serviceTypesRepository = {
    findByIdOrThrow: jest.fn(),
  } as unknown as never;
  const service = new BackorderService(
    backordersRepository,
    {} as never,
    servicePlansRepository,
    serviceTypesRepository,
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
    {} as never,
    {
      requiresProvisioning: jest.fn().mockReturnValue(false),
      supportsOsImageSelection: jest.fn().mockReturnValue(false),
    } as never,
    { getProvider: jest.fn().mockReturnValue(undefined) } as never,
    { assertServerTypeOffered: jest.fn(), monthlyBase: jest.fn().mockResolvedValue(null) } as never,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    (backordersRepository.claimForFulfilment as jest.Mock).mockResolvedValue(true);
    (backordersRepository.releaseFulfilmentClaim as jest.Mock).mockResolvedValue(undefined);
  });

  it('rejects retry when customer server type is not in allowedServerTypes', async () => {
    backordersRepository.findByIdOrThrow = jest.fn().mockResolvedValue({
      id: 'bo-1',
      status: BackorderStatus.PENDING,
      userId: 'user-1',
      planId: 'plan-1',
      requestedConfigSnapshot: { serverType: 'cx99' },
    });
    (servicePlansRepository as { findByIdOrThrow: jest.Mock }).findByIdOrThrow.mockResolvedValue({
      id: 'plan-1',
      serviceTypeId: 'st-1',
      allowCustomerServerTypeSelection: true,
      allowedServerTypes: ['cx11'],
      providerConfigDefaults: {},
      isActive: true,
    });
    (serviceTypesRepository as { findByIdOrThrow: jest.Mock }).findByIdOrThrow.mockResolvedValue({
      id: 'st-1',
      provider: 'other',
      configSchema: {},
    });

    await expect(service.retry('bo-1')).rejects.toBeInstanceOf(BadRequestException);
    // The failed attempt hands the claim back so the next retry can pick the backorder up again.
    expect(backordersRepository.releaseFulfilmentClaim).toHaveBeenCalledWith('bo-1', BackorderStatus.PENDING);
  });
});

describe('BackorderService fulfilment claim', () => {
  const backordersRepository = {
    findByIdOrThrow: jest.fn(),
    update: jest.fn(),
    claimForFulfilment: jest.fn(),
    releaseFulfilmentClaim: jest.fn(),
  };
  const servicePlansRepository = { findByIdOrThrow: jest.fn() };
  const service = new BackorderService(
    backordersRepository as never,
    {} as never,
    servicePlansRepository as never,
    { findByIdOrThrow: jest.fn() } as never,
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
    {} as never,
    {
      requiresProvisioning: jest.fn().mockReturnValue(false),
      supportsOsImageSelection: jest.fn().mockReturnValue(false),
    } as never,
    { getProvider: jest.fn() } as never,
    { assertServerTypeOffered: jest.fn(), monthlyBase: jest.fn().mockResolvedValue(null) } as never,
  );
  const pending = { id: 'bo-1', status: BackorderStatus.RETRYING, userId: 'user-1', planId: 'plan-1' };

  beforeEach(() => {
    jest.clearAllMocks();
    backordersRepository.findByIdOrThrow.mockResolvedValue(pending);
    backordersRepository.update.mockImplementation(async (id: string, dto: object) => ({ ...pending, id, ...dto }));
  });

  it('skips without provisioning when a concurrent retry already claimed the backorder', async () => {
    backordersRepository.claimForFulfilment.mockResolvedValue(false);
    backordersRepository.findByIdOrThrow
      .mockResolvedValueOnce(pending)
      .mockResolvedValueOnce({ ...pending, status: BackorderStatus.FULFILLING });

    const result = await service.retry('bo-1');

    expect(result.status).toBe(BackorderStatus.FULFILLING);
    expect(servicePlansRepository.findByIdOrThrow).not.toHaveBeenCalled();
    expect(backordersRepository.releaseFulfilmentClaim).not.toHaveBeenCalled();
  });

  it('keeps a backorder of a deactivated plan open instead of fulfilling it', async () => {
    backordersRepository.claimForFulfilment.mockResolvedValue(true);
    servicePlansRepository.findByIdOrThrow.mockResolvedValue({ id: 'plan-1', isActive: false });

    const result = await service.retry('bo-1');

    expect(result.status).toBe(BackorderStatus.RETRYING);
    expect(backordersRepository.update).toHaveBeenCalledWith('bo-1', {
      status: BackorderStatus.RETRYING,
      failureReason: 'This plan is no longer available for ordering',
    });
  });

  it('never fulfils a backorder of a plan that requires a customer cloud account on the platform', async () => {
    backordersRepository.claimForFulfilment.mockResolvedValue(true);
    servicePlansRepository.findByIdOrThrow.mockResolvedValue({
      id: 'plan-1',
      isActive: true,
      customerCloudAccountMode: 'required',
    });

    const result = await service.retry('bo-1');

    expect(result.status).toBe(BackorderStatus.RETRYING);
    expect(backordersRepository.update).toHaveBeenCalledWith('bo-1', {
      status: BackorderStatus.RETRYING,
      failureReason: "This plan runs in the customer's own cloud account and cannot be backordered",
    });
  });

  it('releases the claim to the previous status when fulfilment throws', async () => {
    backordersRepository.claimForFulfilment.mockResolvedValue(true);
    servicePlansRepository.findByIdOrThrow.mockRejectedValue(new Error('db down'));

    await expect(service.retry('bo-1')).rejects.toThrow('db down');
    expect(backordersRepository.releaseFulfilmentClaim).toHaveBeenCalledWith('bo-1', BackorderStatus.RETRYING);
  });
});

describe('BackorderService mapToResponse currency', () => {
  const plan = { id: 'plan-1', name: 'Cloud', serviceTypeId: 'type-1', taxCategory: 'standard', basePrice: '10' };
  const serviceType = { id: 'type-1', provider: 'hetzner', providerDefaults: {} };
  const row = {
    id: 'bo-1',
    userId: 'user-1',
    serviceTypeId: 'type-1',
    planId: 'plan-1',
    status: BackorderStatus.PENDING,
    requestedConfigSnapshot: {},
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  const taxContext = {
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
  const computeLines = jest.fn((lines: Array<{ unitPriceNet: number }>) => ({
    totalGross: Math.round(lines[0].unitPriceNet * 119) / 100,
    lines: [{ taxRate: 19 }],
    taxTotal: 0,
  }));
  const customerCurrency = { resolve: jest.fn() };
  const planPeriodNet = jest.fn();

  function service() {
    return new BackorderService(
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
      { getServerTypes: jest.fn().mockResolvedValue([]) } as never,
      { calculate: jest.fn().mockReturnValue({ totalPrice: 10 }) } as never,
      { computeLines } as never,
      taxContext as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      { assertServerTypeOffered: jest.fn(), monthlyBase: jest.fn().mockResolvedValue(null) } as never,
      customerCurrency as never,
      { planPeriodNet } as never,
    );
  }

  beforeEach(() => jest.clearAllMocks());

  it('keeps EUR backorders on the EUR price', async () => {
    customerCurrency.resolve.mockResolvedValue('EUR');

    const result = await service().mapToResponse(row as never, plan as never, serviceType as never);

    expect(result).toEqual(expect.objectContaining({ currency: 'EUR', periodTotalPrice: 11.9 }));
    expect(planPeriodNet).not.toHaveBeenCalled();
  });

  it('prices backorders in the customer currency', async () => {
    customerCurrency.resolve.mockResolvedValue('USD');
    planPeriodNet.mockResolvedValue(11);

    const result = await service().mapToResponse(row as never, plan as never, serviceType as never);

    expect(planPeriodNet).toHaveBeenCalledWith(expect.objectContaining({ currency: 'USD' }));
    expect(result).toEqual(expect.objectContaining({ currency: 'USD', periodTotalPrice: 13.09 }));
  });
});

describe('BackorderService cloud-init delivery', () => {
  const backorder = {
    id: 'bo-1',
    status: BackorderStatus.PENDING,
    userId: 'user-1',
    planId: 'plan-1',
    requestedConfigSnapshot: {},
  };
  const backordersRepository = {
    findByIdOrThrow: jest.fn(),
    update: jest.fn(async (id: string, dto: object) => ({ ...backorder, id, ...dto })),
    claimForFulfilment: jest.fn(),
    releaseFulfilmentClaim: jest.fn(),
  };
  const plan = {
    id: 'plan-1',
    serviceTypeId: 'st-1',
    isActive: true,
    billingIntervalType: 'month',
    billingIntervalValue: 1,
    providerConfigDefaults: { service: 'none', region: 'fsn1', serverType: 'cx23' },
  };
  const subscriptionsRepository = {
    create: jest.fn().mockResolvedValue({ id: 'sub-1', userId: 'user-1', planId: 'plan-1' }),
    findByIdOrThrow: jest.fn().mockResolvedValue({ id: 'sub-1' }),
  };
  const subscriptionItemsRepository = {
    create: jest.fn().mockResolvedValue({ id: 'item-1' }),
    updateSshPrivateKey: jest.fn(),
    updateProviderReference: jest.fn(),
    updateProvisioningStatus: jest.fn(),
  };
  const provisioningDispatchService = {
    provision: jest.fn(),
    getServerInfo: jest.fn().mockResolvedValue({ publicIp: '1.2.3.4' }),
    ensurePublicIpForDns: jest.fn().mockResolvedValue('1.2.3.4'),
  };
  const monthlyBase = jest.fn();
  const assertServerTypeOffered = jest.fn();
  const scriptDeliveryService = {
    prepareUserData: jest.fn().mockResolvedValue('stub-user-data'),
    wipeForItem: jest.fn().mockResolvedValue(undefined),
  };
  const service = new BackorderService(
    backordersRepository as never,
    { checkAvailability: jest.fn().mockResolvedValue({ isAvailable: true }) } as never,
    { findByIdOrThrow: jest.fn().mockResolvedValue(plan) } as never,
    {
      findByIdOrThrow: jest
        .fn()
        .mockResolvedValue({ id: 'st-1', provider: 'hetzner', configSchema: {}, providerDefaults: {} }),
    } as never,
    subscriptionsRepository as never,
    subscriptionItemsRepository as never,
    {
      calculateSchedule: jest.fn().mockReturnValue({
        currentPeriodStart: new Date(),
        currentPeriodEnd: new Date(),
        nextBillingAt: new Date(),
      }),
    } as never,
    provisioningDispatchService as never,
    { reserveHostname: jest.fn().mockResolvedValue('host-1'), releaseHostname: jest.fn() } as never,
    {
      resolveTarget: jest.fn().mockResolvedValue({ zone: null, baseDomain: 'spirde.com' }),
      assignTarget: jest.fn(),
      createHostnameRecord: jest.fn(),
    } as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    { recordOpenPositionForPeriod: jest.fn() } as never,
    { buildUserData: jest.fn().mockReturnValue('built-user-data') } as never,
    {
      requiresProvisioning: jest.fn().mockReturnValue(true),
      supportsOsImageSelection: jest.fn().mockReturnValue(false),
    } as never,
    { getProvider: jest.fn().mockReturnValue(undefined) } as never,
    { monthlyBase, assertServerTypeOffered } as never,
    undefined,
    undefined,
    undefined,
    undefined,
    scriptDeliveryService as never,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    backordersRepository.findByIdOrThrow.mockResolvedValue(backorder);
    backordersRepository.claimForFulfilment.mockResolvedValue(true);
    monthlyBase.mockResolvedValue(null);
  });

  it('keeps the price of the day it is fulfilled on the subscription', async () => {
    provisioningDispatchService.provision.mockResolvedValue({ serverId: 'srv-1' });
    monthlyBase.mockResolvedValue(5.5);

    await service.retry('bo-1');

    expect(subscriptionItemsRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({ configSnapshot: expect.objectContaining({ billingBasePrice: 5.5 }) }),
    );
  });

  it('creates nothing for a server type the plan does not offer', async () => {
    assertServerTypeOffered.mockRejectedValueOnce(new Error('not offered'));

    await expect(service.retry('bo-1')).rejects.toThrow('not offered');
    expect(assertServerTypeOffered).toHaveBeenCalledWith(
      expect.objectContaining({ provider: 'hetzner', priced: true }),
    );
    expect(subscriptionsRepository.create).not.toHaveBeenCalled();
    expect(provisioningDispatchService.provision).not.toHaveBeenCalled();
  });

  it('provisions with the user data prepared by the cloud-init delivery', async () => {
    provisioningDispatchService.provision.mockResolvedValue({ serverId: 'srv-1' });

    await service.retry('bo-1');

    expect(scriptDeliveryService.prepareUserData).toHaveBeenCalledWith({
      provider: 'hetzner',
      subscriptionItemId: 'item-1',
      userData: 'built-user-data',
    });
    expect(provisioningDispatchService.provision).toHaveBeenCalledWith(
      'hetzner',
      expect.objectContaining({ userData: 'stub-user-data' }),
      expect.anything(),
    );
    expect(scriptDeliveryService.wipeForItem).not.toHaveBeenCalled();
  });

  it('wipes the payload when the provider rejects the server', async () => {
    provisioningDispatchService.provision.mockRejectedValue(new Error('provider exploded'));

    await expect(service.retry('bo-1')).rejects.toThrow('provider exploded');
    expect(scriptDeliveryService.wipeForItem).toHaveBeenCalledWith('item-1');
  });

  it('keeps the payload when the server exists and a later step fails', async () => {
    provisioningDispatchService.provision.mockResolvedValue({ serverId: 'srv-1' });
    provisioningDispatchService.getServerInfo.mockRejectedValueOnce(new Error('post-provision failure'));

    await expect(service.retry('bo-1')).rejects.toThrow('post-provision failure');
    expect(scriptDeliveryService.wipeForItem).not.toHaveBeenCalled();
  });
});

describe('BackorderService OS image resolution', () => {
  const backordersRepository = {
    findByIdOrThrow: jest.fn(),
    update: jest.fn(async (id: string, dto: object) => ({ id, ...dto })),
    claimForFulfilment: jest.fn().mockResolvedValue(true),
    releaseFulfilmentClaim: jest.fn(),
  };
  const plan = {
    id: 'plan-1',
    serviceTypeId: 'st-1',
    isActive: true,
    allowCustomerOsImageSelection: true,
    billingIntervalType: 'month',
    billingIntervalValue: 1,
    providerConfigDefaults: { service: 'none', region: 'fsn1', serverType: 'cx23', osImage: 'ubuntu-24.04' },
  };
  const servicePlansRepository = { findByIdOrThrow: jest.fn() };
  const subscriptionItemsRepository = {
    create: jest.fn().mockResolvedValue({ id: 'item-1' }),
    updateSshPrivateKey: jest.fn(),
    updateProviderReference: jest.fn(),
    updateProvisioningStatus: jest.fn(),
  };
  const provisioningDispatchService = {
    provision: jest.fn().mockResolvedValue({ serverId: 'srv-1' }),
    getServerInfo: jest.fn().mockResolvedValue({ publicIp: '1.2.3.4' }),
    ensurePublicIpForDns: jest.fn().mockResolvedValue('1.2.3.4'),
  };
  const osImageSelection = { resolveOrderOsImage: jest.fn() };
  const service = new BackorderService(
    backordersRepository as never,
    { checkAvailability: jest.fn().mockResolvedValue({ isAvailable: true }) } as never,
    servicePlansRepository as never,
    {
      findByIdOrThrow: jest
        .fn()
        .mockResolvedValue({ id: 'st-1', provider: 'hetzner', configSchema: {}, providerDefaults: {} }),
    } as never,
    {
      create: jest.fn().mockResolvedValue({ id: 'sub-1', userId: 'user-1', planId: 'plan-1' }),
      findByIdOrThrow: jest.fn().mockResolvedValue({ id: 'sub-1' }),
    } as never,
    subscriptionItemsRepository as never,
    {
      calculateSchedule: jest.fn().mockReturnValue({
        currentPeriodStart: new Date(),
        currentPeriodEnd: new Date(),
        nextBillingAt: new Date(),
      }),
    } as never,
    provisioningDispatchService as never,
    { reserveHostname: jest.fn().mockResolvedValue('host-1'), releaseHostname: jest.fn() } as never,
    {
      resolveTarget: jest.fn().mockResolvedValue({ zone: null, baseDomain: 'spirde.com' }),
      assignTarget: jest.fn(),
      createHostnameRecord: jest.fn(),
    } as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    { recordOpenPositionForPeriod: jest.fn() } as never,
    { buildUserData: jest.fn().mockReturnValue('built-user-data') } as never,
    {
      requiresProvisioning: jest.fn().mockReturnValue(true),
      supportsOsImageSelection: jest.fn().mockReturnValue(true),
    } as never,
    { getProvider: jest.fn().mockReturnValue(undefined) } as never,
    { assertServerTypeOffered: jest.fn(), monthlyBase: jest.fn().mockResolvedValue(null) } as never,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    osImageSelection as never,
  );

  function backorder(requestedConfigSnapshot: Record<string, unknown>) {
    backordersRepository.findByIdOrThrow.mockResolvedValue({
      id: 'bo-1',
      status: BackorderStatus.PENDING,
      userId: 'user-1',
      planId: 'plan-1',
      requestedConfigSnapshot,
    });
  }

  beforeEach(() => {
    jest.clearAllMocks();
    servicePlansRepository.findByIdOrThrow.mockResolvedValue(plan);
    osImageSelection.resolveOrderOsImage.mockResolvedValue({
      osImage: 'debian-12',
      osImageProviderRef: 'debian-12',
    });
  });

  it('resolves the image without addons and provisions with it', async () => {
    backorder({ osImage: 'debian-12', osImageProviderRef: 'client-ref' });

    await service.retry('bo-1');

    expect(osImageSelection.resolveOrderOsImage).toHaveBeenCalledWith(
      expect.objectContaining({
        plan,
        provider: 'hetzner',
        addons: [],
        requestedOsImage: 'debian-12',
        selection: { service: 'none', scriptId: null },
        region: 'fsn1',
        serverType: 'cx23',
      }),
    );
    expect(provisioningDispatchService.provision).toHaveBeenCalledWith(
      'hetzner',
      expect.objectContaining({ osImage: 'debian-12', osImageProviderRef: 'debian-12' }),
      expect.anything(),
    );
  });

  it('ignores the requested image when the plan flag is off', async () => {
    servicePlansRepository.findByIdOrThrow.mockResolvedValue({ ...plan, allowCustomerOsImageSelection: false });
    osImageSelection.resolveOrderOsImage.mockResolvedValue({
      osImage: 'ubuntu-24.04',
      osImageProviderRef: 'ubuntu-24.04',
    });
    backorder({ osImage: 'debian-12' });

    await service.retry('bo-1');

    expect(osImageSelection.resolveOrderOsImage).toHaveBeenCalledWith(
      expect.objectContaining({ requestedOsImage: null }),
    );
    expect(provisioningDispatchService.provision).toHaveBeenCalledWith(
      'hetzner',
      expect.objectContaining({ osImage: 'ubuntu-24.04', osImageProviderRef: 'ubuntu-24.04' }),
      expect.anything(),
    );
  });

  it('provisions the default image without a stored ref when nothing resolved', async () => {
    osImageSelection.resolveOrderOsImage.mockResolvedValue(null);
    backorder({ osImageProviderRef: 'client-ref' });

    await service.retry('bo-1');

    const config = provisioningDispatchService.provision.mock.calls[0][1];

    expect(config.osImage).toBe('ubuntu-26.04');
    expect(config).not.toHaveProperty('osImageProviderRef');
  });
});
