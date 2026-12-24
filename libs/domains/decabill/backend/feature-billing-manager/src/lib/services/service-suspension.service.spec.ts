import { BadRequestException, ForbiddenException } from '@nestjs/common';

import { ProvisioningStatus, ServiceSuspensionSource } from '../entities/subscription-item.entity';
import { SubscriptionStatus } from '../entities/subscription.entity';

import { ServiceSuspensionService } from './service-suspension.service';

describe('ServiceSuspensionService', () => {
  const subscriptionsRepository = { findByIdOrThrow: jest.fn() };
  const itemsRepository = {
    findByIdAndSubscriptionId: jest.fn(),
    updateSuspension: jest.fn(),
    claimSuspension: jest.fn().mockResolvedValue(true),
    setSuspensionState: jest.fn(),
    clearSuspension: jest.fn().mockResolvedValue(true),
    hasSuspendedItem: jest.fn(),
    findLiveProvisionedByUserId: jest.fn(),
  };
  const dispatch = { supportsSuspension: jest.fn(), suspendServer: jest.fn(), unsuspendServer: jest.fn() };
  const publisher = { publish: jest.fn() };
  const auditLog = { log: jest.fn() };
  const service = new ServiceSuspensionService(
    subscriptionsRepository as never,
    itemsRepository as never,
    dispatch as never,
    publisher as never,
    auditLog as never,
  );
  const subscription = { id: 's1', userId: 'owner', status: SubscriptionStatus.ACTIVE };
  const item = (overrides: Record<string, unknown> = {}) => ({
    id: 'i1',
    subscriptionId: 's1',
    provisioningStatus: ProvisioningStatus.ACTIVE,
    providerReference: '123',
    serviceType: { provider: 'hetzner', providerDefaults: {} },
    configSnapshot: {},
    suspendedAt: null,
    suspensionSource: null,
    suspensionState: null,
    ...overrides,
  });

  beforeEach(() => {
    jest.clearAllMocks();
    itemsRepository.claimSuspension.mockResolvedValue(true);
    itemsRepository.clearSuspension.mockResolvedValue(true);
    subscriptionsRepository.findByIdOrThrow.mockResolvedValue(subscription);
    dispatch.supportsSuspension.mockReturnValue(true);
  });

  it('suspends at the provider and records the state', async () => {
    itemsRepository.findByIdAndSubscriptionId.mockResolvedValue(item());
    dispatch.suspendServer.mockResolvedValue({ wasRunning: true, previousStatus: 'running' });

    await expect(
      service.suspend({
        subscriptionId: 's1',
        itemId: 'i1',
        source: ServiceSuspensionSource.ADMIN,
        reason: ' abuse\u0007 report ',
        actorUserId: 'admin',
      }),
    ).resolves.toEqual({ itemId: 'i1', suspended: true, providerApplied: true });

    expect(itemsRepository.claimSuspension).toHaveBeenCalledWith(
      'i1',
      expect.objectContaining({ source: ServiceSuspensionSource.ADMIN, reason: 'abuse  report', actorUserId: 'admin' }),
    );
    expect(itemsRepository.setSuspensionState).toHaveBeenCalledWith('i1', expect.any(Date), {
      wasRunning: true,
      previousStatus: 'running',
    });
    expect(publisher.publish).toHaveBeenCalledWith(
      'subscription.service.suspended',
      expect.objectContaining({ itemId: 'i1', source: ServiceSuspensionSource.ADMIN }),
      'owner',
    );
  });

  it('records the suspension only when the provider has no hooks', async () => {
    itemsRepository.findByIdAndSubscriptionId.mockResolvedValue(item());
    dispatch.supportsSuspension.mockReturnValue(false);

    await expect(
      service.suspend({ subscriptionId: 's1', itemId: 'i1', source: ServiceSuspensionSource.DUNNING }),
    ).resolves.toMatchObject({ providerApplied: false });
    expect(dispatch.suspendServer).not.toHaveBeenCalled();
  });

  it('fails without recording when the provider fails', async () => {
    itemsRepository.findByIdAndSubscriptionId.mockResolvedValue(item());
    dispatch.suspendServer.mockRejectedValue(new Error('rate limited'));

    await expect(
      service.suspend({ subscriptionId: 's1', itemId: 'i1', source: ServiceSuspensionSource.ADMIN }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(itemsRepository.clearSuspension).toHaveBeenCalledWith('i1', expect.any(Date));
    expect(itemsRepository.setSuspensionState).not.toHaveBeenCalled();
  });

  it('does not call the provider when another suspension claimed the service first', async () => {
    itemsRepository.findByIdAndSubscriptionId
      .mockResolvedValueOnce(item())
      .mockResolvedValueOnce(item({ suspendedAt: new Date(), suspensionSource: ServiceSuspensionSource.DUNNING }));
    itemsRepository.claimSuspension.mockResolvedValueOnce(false);

    await expect(
      service.suspend({ subscriptionId: 's1', itemId: 'i1', source: ServiceSuspensionSource.DUNNING }),
    ).resolves.toMatchObject({ suspended: true, providerApplied: false });
    expect(dispatch.suspendServer).not.toHaveBeenCalled();
  });

  it('lets an admin take over a dunning suspension without calling the provider', async () => {
    itemsRepository.findByIdAndSubscriptionId.mockResolvedValue(
      item({
        suspendedAt: new Date(),
        suspensionSource: ServiceSuspensionSource.DUNNING,
        suspensionState: { wasRunning: true },
      }),
    );

    await service.suspend({
      subscriptionId: 's1',
      itemId: 'i1',
      source: ServiceSuspensionSource.ADMIN,
      actorUserId: 'a',
    });

    expect(dispatch.suspendServer).not.toHaveBeenCalled();
    expect(itemsRepository.updateSuspension).toHaveBeenCalledWith(
      'i1',
      expect.objectContaining({
        suspensionSource: ServiceSuspensionSource.ADMIN,
        suspensionState: { wasRunning: true },
      }),
    );
  });

  it('rejects suspending a service that is not deployed', async () => {
    itemsRepository.findByIdAndSubscriptionId.mockResolvedValue(
      item({ provisioningStatus: ProvisioningStatus.PENDING }),
    );

    await expect(
      service.suspend({ subscriptionId: 's1', itemId: 'i1', source: ServiceSuspensionSource.ADMIN }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('restores the provider state on unsuspend', async () => {
    itemsRepository.findByIdAndSubscriptionId.mockResolvedValue(
      item({
        suspendedAt: new Date(),
        suspensionSource: ServiceSuspensionSource.ADMIN,
        suspensionState: { wasRunning: true },
        subscription,
      }),
    );

    await expect(service.unsuspend({ subscriptionId: 's1', itemId: 'i1', actorUserId: 'a' })).resolves.toEqual({
      itemId: 'i1',
      suspended: false,
      providerApplied: true,
    });
    expect(dispatch.unsuspendServer).toHaveBeenCalledWith('hetzner', '123', { wasRunning: true }, expect.anything());
    expect(itemsRepository.clearSuspension).toHaveBeenCalledWith('i1', expect.any(Date));
  });

  it('never lifts an admin suspension when only dunning suspensions may be lifted', async () => {
    itemsRepository.findByIdAndSubscriptionId.mockResolvedValue(
      item({ suspendedAt: new Date(), suspensionSource: ServiceSuspensionSource.ADMIN, subscription }),
    );

    await expect(
      service.unsuspend({ subscriptionId: 's1', itemId: 'i1', onlySource: ServiceSuspensionSource.DUNNING }),
    ).resolves.toMatchObject({ suspended: true });
    expect(itemsRepository.clearSuspension).not.toHaveBeenCalled();
  });

  it('suspends and lifts all services of a customer for dunning', async () => {
    itemsRepository.findLiveProvisionedByUserId.mockResolvedValue([
      item({ id: 'a' }),
      item({ id: 'b', suspendedAt: new Date(), suspensionSource: ServiceSuspensionSource.ADMIN }),
    ]);
    itemsRepository.findByIdAndSubscriptionId.mockImplementation(async (id: string) => item({ id }));
    dispatch.suspendServer.mockResolvedValue({ wasRunning: false });

    await expect(service.suspendCustomerForDunning('owner', 'overdue')).resolves.toBe(1);

    itemsRepository.findLiveProvisionedByUserId.mockResolvedValue([
      item({ id: 'a', suspendedAt: new Date(), suspensionSource: ServiceSuspensionSource.DUNNING }),
      item({ id: 'b', suspendedAt: new Date(), suspensionSource: ServiceSuspensionSource.ADMIN }),
    ]);
    itemsRepository.findByIdAndSubscriptionId.mockImplementation(async (id: string) =>
      item({ id, suspendedAt: new Date(), suspensionSource: ServiceSuspensionSource.DUNNING, subscription }),
    );

    await expect(service.liftDunningSuspensions('owner')).resolves.toBe(1);
  });

  it('blocks customer orders while any service of the customer is suspended', async () => {
    itemsRepository.findLiveProvisionedByUserId.mockResolvedValue([item({ id: 'a' })]);

    await expect(service.assertCustomerHasNoSuspendedService('owner')).resolves.toBeUndefined();

    itemsRepository.findLiveProvisionedByUserId.mockResolvedValue([
      item({ id: 'a' }),
      item({ id: 'b', suspendedAt: new Date(), suspensionSource: ServiceSuspensionSource.ADMIN }),
    ]);

    await expect(service.assertCustomerHasNoSuspendedService('owner')).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('blocks customer actions on suspended services and subscriptions', async () => {
    itemsRepository.findByIdAndSubscriptionId.mockResolvedValue(item({ suspendedAt: new Date() }));
    itemsRepository.hasSuspendedItem.mockResolvedValue(true);

    await expect(service.assertItemNotSuspended('s1', 'i1')).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.assertSubscriptionNotSuspended('s1')).rejects.toBeInstanceOf(ForbiddenException);
  });

  describe('customer cloud services', () => {
    const cloudCredentials = { credentialsFor: jest.fn(async () => ({ apiToken: 'customer', strict: true })) };
    const cloudService = new ServiceSuspensionService(
      subscriptionsRepository as never,
      itemsRepository as never,
      dispatch as never,
      publisher as never,
      auditLog as never,
      cloudCredentials as never,
    );

    it('refuses manual (admin) suspensions, including taking over a dunning suspension', async () => {
      itemsRepository.findByIdAndSubscriptionId.mockResolvedValue(item({ customerCloudAccountId: 'acc-1' }));

      await expect(
        cloudService.suspend({ subscriptionId: 's1', itemId: 'i1', source: ServiceSuspensionSource.ADMIN }),
      ).rejects.toMatchObject({ response: expect.objectContaining({ code: 'customer_cloud_manual_suspension' }) });

      itemsRepository.findByIdAndSubscriptionId.mockResolvedValue(
        item({
          customerCloudAccountId: 'acc-1',
          suspendedAt: new Date(),
          suspensionSource: ServiceSuspensionSource.DUNNING,
        }),
      );

      await expect(
        cloudService.suspend({ subscriptionId: 's1', itemId: 'i1', source: ServiceSuspensionSource.ADMIN }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(itemsRepository.claimSuspension).not.toHaveBeenCalled();
      expect(itemsRepository.updateSuspension).not.toHaveBeenCalled();
    });

    it('keeps dunning suspensions, applied with the customer account credentials', async () => {
      itemsRepository.findByIdAndSubscriptionId.mockResolvedValue(item({ customerCloudAccountId: 'acc-1' }));
      dispatch.suspendServer.mockResolvedValue({ wasRunning: true });

      await expect(
        cloudService.suspend({ subscriptionId: 's1', itemId: 'i1', source: ServiceSuspensionSource.DUNNING }),
      ).resolves.toMatchObject({ suspended: true, providerApplied: true });
      expect(dispatch.suspendServer).toHaveBeenCalledWith('hetzner', '123', { apiToken: 'customer', strict: true });
    });
  });
});
