import { runWithTenantId } from '@forepath/shared/backend';
import { IsNull, LessThanOrEqual, Not } from 'typeorm';

import { ProvisioningStatus } from '../entities/subscription-item.entity';

import { SubscriptionItemsRepository } from './subscription-items.repository';

describe('SubscriptionItemsRepository', () => {
  const mockGetMany = jest.fn();
  const mockGetOne = jest.fn();
  const mockGetRawMany = jest.fn();
  const mockInnerJoin = jest.fn().mockReturnThis();
  const mockAndWhere = jest.fn().mockReturnThis();
  const mockWhere = jest.fn().mockReturnThis();
  const mockInnerJoinAndSelect = jest.fn().mockReturnThis();
  const mockLeftJoinAndSelect = jest.fn().mockReturnThis();
  const mockSelect = jest.fn().mockReturnThis();
  const mockOrderBy = jest.fn().mockReturnThis();
  const mockAddOrderBy = jest.fn().mockReturnThis();
  const mockTake = jest.fn().mockReturnThis();
  const createQueryBuilderReturn = {
    innerJoin: mockInnerJoin,
    innerJoinAndSelect: mockInnerJoinAndSelect,
    leftJoinAndSelect: mockLeftJoinAndSelect,
    select: mockSelect,
    orderBy: mockOrderBy,
    addOrderBy: mockAddOrderBy,
    take: mockTake,
    where: mockWhere,
    andWhere: mockAndWhere,
    getMany: mockGetMany,
    getOne: mockGetOne,
    getRawMany: mockGetRawMany,
  };
  const mockCreateQueryBuilder = jest.fn(() => createQueryBuilderReturn);
  const mockRepository = {
    findOne: jest.fn(),
    find: jest.fn(),
    create: jest.fn(),
    save: jest.fn(),
    createQueryBuilder: mockCreateQueryBuilder,
  };
  const repository = new SubscriptionItemsRepository(mockRepository as never);

  beforeEach(() => {
    jest.resetAllMocks();
    mockCreateQueryBuilder.mockImplementation(() => createQueryBuilderReturn);
    mockWhere.mockReturnThis();
    mockAndWhere.mockReturnThis();
    mockInnerJoin.mockReturnThis();
    mockInnerJoinAndSelect.mockReturnThis();
    mockLeftJoinAndSelect.mockReturnThis();
    mockSelect.mockReturnThis();
    mockOrderBy.mockReturnThis();
    mockAddOrderBy.mockReturnThis();
    mockTake.mockReturnThis();
  });

  it('creates subscription item', async () => {
    const dto = {
      subscriptionId: 'sub-1',
      serviceTypeId: 'stype-1',
      configSnapshot: { region: 'fsn1' },
      provisioningStatus: ProvisioningStatus.PENDING,
    };

    mockRepository.create.mockReturnValue(dto);
    mockRepository.save.mockResolvedValue({ id: 'item-1', ...dto });

    const result = await repository.create(dto);

    expect(result.id).toBe('item-1');
  });

  it('updates provider reference for tenant-scoped item', async () => {
    const existing = {
      id: 'item-1',
      subscriptionId: 'sub-1',
      providerReference: null,
    };

    mockGetOne.mockResolvedValue(existing);
    mockRepository.save.mockResolvedValue({ ...existing, providerReference: 'server-123' });

    const result = await runWithTenantId('default', () => repository.updateProviderReference('item-1', 'server-123'));

    expect(result.providerReference).toBe('server-123');
    expect(mockAndWhere).toHaveBeenCalledWith('user.tenant_id = :tenantId', { tenantId: 'default' });
  });

  it('clears the provider reference with null (save() would skip undefined)', async () => {
    mockGetOne.mockResolvedValue({ id: 'item-1', subscriptionId: 'sub-1', providerReference: 'server-123' });
    mockRepository.save.mockImplementation(async (entity: unknown) => entity);

    await runWithTenantId('default', () => repository.clearProviderReference('item-1'));

    expect(mockRepository.save).toHaveBeenCalledWith(expect.objectContaining({ providerReference: null }));
  });

  it('throws when item not found for provider reference update', async () => {
    mockGetOne.mockResolvedValue(null);

    await expect(
      runWithTenantId('default', () => repository.updateProviderReference('nonexistent', 'server-123')),
    ).rejects.toThrow('Subscription item nonexistent not found');
  });

  it('finds items by subscription in tenant', async () => {
    const items = [
      { id: 'item-1', subscriptionId: 'sub-1', serviceType: { provider: 'hetzner' } },
      { id: 'item-2', subscriptionId: 'sub-1', serviceType: { provider: 'hetzner' } },
    ];

    mockGetMany.mockResolvedValue(items);

    const result = await runWithTenantId('default', () => repository.findBySubscription('sub-1'));

    expect(result).toEqual(items);
    expect(mockAndWhere).toHaveBeenCalledWith('user.tenant_id = :tenantId', { tenantId: 'default' });
  });

  it('findProvisionedWithSshKey returns tenant-scoped items', async () => {
    const items = [
      {
        id: 'item-1',
        subscriptionId: 'sub-1',
        providerReference: 'srv-1',
        sshPrivateKey: 'key',
        subscription: { status: 'active' },
        serviceType: { provider: 'hetzner' },
      },
    ];

    mockGetMany.mockResolvedValue(items);

    const result = await runWithTenantId('default', () => repository.findProvisionedWithSshKey());

    expect(mockAndWhere).toHaveBeenCalledWith('user.tenant_id = :tenantId', { tenantId: 'default' });
    expect(result).toEqual(items);
  });

  it('findLiveProvisionedWithSshKey filters live subscription statuses', async () => {
    const items = [{ id: 'item-1' }];

    mockGetMany.mockResolvedValue(items);

    const result = await runWithTenantId('acme', () => repository.findLiveProvisionedWithSshKey());

    expect(mockAndWhere).toHaveBeenCalledWith('sub.status IN (:...liveStatuses)', {
      liveStatuses: [
        'active',
        'pending_cancel',
        'pending_withdrawal',
        'pending_instant_cancel',
        'pending_config_change',
        'pending_backorder',
      ],
    });
    expect(mockAndWhere).toHaveBeenCalledWith('user.tenant_id = :tenantId', { tenantId: 'acme' });
    expect(result).toEqual(items);
  });

  it('findLiveProvisionedWithActiveModule scopes to the user, tenant, live subscriptions and the active module', async () => {
    const items = [{ id: 'item-1' }];

    mockGetMany.mockResolvedValue(items);

    const result = await runWithTenantId('acme', () =>
      repository.findLiveProvisionedWithActiveModule('user-1', 'interconnect'),
    );

    expect(mockWhere).toHaveBeenCalledWith('sub.user_id = :userId', { userId: 'user-1' });
    expect(mockAndWhere).toHaveBeenCalledWith('item.provisioning_status = :status', { status: 'active' });
    expect(mockAndWhere).toHaveBeenCalledWith(expect.stringContaining('addon.module_key = :moduleKey'), {
      moduleKey: 'interconnect',
    });
    expect(mockAndWhere).toHaveBeenCalledWith(
      expect.stringContaining('addon.tenant_id = :tenantId'),
      expect.anything(),
    );
    expect(mockAndWhere).toHaveBeenCalledWith('user.tenant_id = :tenantId', { tenantId: 'acme' });
    expect(mockTake).toHaveBeenCalledWith(500);
    expect(result).toEqual(items);
    expect(await repository.findLiveProvisionedWithActiveModule('', 'interconnect')).toEqual([]);
  });

  it('findAllLiveProvisionedWithActiveModule finds the servers of every customer of the tenant', async () => {
    const items = [{ id: 'item-1' }];

    mockGetMany.mockResolvedValue(items);

    await expect(
      runWithTenantId('acme', () => repository.findAllLiveProvisionedWithActiveModule('container-manager')),
    ).resolves.toEqual(items);

    expect(mockWhere).toHaveBeenCalledWith("item.provisioning_status = 'active'");
    expect(mockAndWhere).toHaveBeenCalledWith('item.suspended_at IS NULL');
    expect(mockAndWhere).toHaveBeenCalledWith(expect.stringContaining('addon.module_key = :moduleKey'), {
      moduleKey: 'container-manager',
      addonTenantId: 'acme',
    });
    expect(mockAndWhere).toHaveBeenCalledWith('user.tenant_id = :tenantId', { tenantId: 'acme' });
  });

  it('findPendingProvisioningIds returns ids of all pending items on active subscriptions', async () => {
    mockGetRawMany.mockResolvedValue([{ id: 'item-1' }, { id: 'item-2' }]);

    const result = await runWithTenantId('default', () => repository.findPendingProvisioningIds(50));

    expect(result).toEqual(['item-1', 'item-2']);
    expect(mockWhere).toHaveBeenCalledWith('item.provisioning_status = :status', { status: 'pending' });
    expect(mockAndWhere).toHaveBeenCalledWith('item.provider_reference IS NULL');
    expect(mockAndWhere).toHaveBeenCalledWith('sub.status = :subStatus', { subStatus: 'active' });
    // The unit job decides per item (provider may come from the config snapshot); items of service types
    // without server provisioning must reach it too, or they stay pending forever.
    expect(mockAndWhere).not.toHaveBeenCalledWith('st.provider IN (:...providers)', expect.anything());
    expect(mockTake).toHaveBeenCalledWith(50);
  });

  it('claimSshAccessGranted returns true when a row is updated', async () => {
    const mockExecute = jest.fn().mockResolvedValue({ affected: 1 });
    const mockUpdateSet = jest.fn().mockReturnValue({
      where: jest.fn().mockReturnValue({
        andWhere: jest.fn().mockReturnValue({
          execute: mockExecute,
        }),
      }),
    });

    mockCreateQueryBuilder.mockReturnValue({
      update: jest.fn().mockReturnValue({
        set: mockUpdateSet,
      }),
    } as never);

    const result = await repository.claimSshAccessGranted('item-1');

    expect(result).toBe(true);
    expect(mockExecute).toHaveBeenCalled();
  });

  it('claimSshAccessGranted returns false when no row is updated', async () => {
    const mockExecute = jest.fn().mockResolvedValue({ affected: 0 });

    mockCreateQueryBuilder.mockReturnValue({
      update: jest.fn().mockReturnValue({
        set: jest.fn().mockReturnValue({
          where: jest.fn().mockReturnValue({
            andWhere: jest.fn().mockReturnValue({
              execute: mockExecute,
            }),
          }),
        }),
      }),
    } as never);

    const result = await repository.claimSshAccessGranted('item-1');

    expect(result).toBe(false);
  });

  describe('server deletions', () => {
    const update = jest.fn();
    const items = new SubscriptionItemsRepository({ ...mockRepository, update } as never);
    const now = new Date('2026-12-25T10:00:00Z');

    beforeEach(() => mockGetOne.mockResolvedValue({ id: 'item-1' }));

    it('completes only for the server that was deleted', async () => {
      update.mockResolvedValueOnce({ affected: 1 }).mockResolvedValueOnce({ affected: 0 });

      expect(await items.completeServerTeardown('item-1', 'srv-1')).toBe(true);
      expect(update).toHaveBeenCalledWith(
        { id: 'item-1', providerReference: 'srv-1' },
        expect.objectContaining({ providerReference: null, teardownAttempts: 0, teardownNextAt: null }),
      );
      expect(await items.completeServerTeardown('item-1', 'srv-1')).toBe(false);
    });

    it('records a failure with its next attempt and keeps the server reference', async () => {
      update.mockResolvedValue({ affected: 1 });

      expect(
        await items.recordServerTeardownFailure('item-1', 'srv-1', {
          attempts: 2,
          failedAt: now,
          nextAt: now,
          error: 'down',
        }),
      ).toBe(true);
      expect(update).toHaveBeenCalledWith(
        { id: 'item-1', providerReference: 'srv-1' },
        { teardownAttempts: 2, teardownFailedAt: now, teardownNextAt: now, teardownLastError: 'down' },
      );
    });

    it('hands a due deletion to one worker only', async () => {
      const until = new Date('2026-12-25T10:10:00Z');

      update.mockResolvedValueOnce({ affected: 1 }).mockResolvedValueOnce({ affected: 0 });

      expect(await items.claimServerTeardown('item-1', now, until)).toBe(true);
      expect(update).toHaveBeenCalledWith(
        { id: 'item-1', teardownNextAt: LessThanOrEqual(now), providerReference: Not(IsNull()) },
        { teardownNextAt: until },
      );
      expect(await items.claimServerTeardown('item-1', now, until)).toBe(false);
    });

    it('finds due deletions of servers that still exist', async () => {
      const due = [{ itemId: 'item-1', subscriptionId: 'sub-1', tenantId: 'default' }];
      const query = { ...createQueryBuilderReturn, addSelect: jest.fn(), limit: jest.fn() };

      query.addSelect.mockReturnValue(query);
      query.limit.mockReturnValue(query);

      for (const step of [mockInnerJoin, mockSelect, mockWhere, mockAndWhere, mockOrderBy]) {
        step.mockReturnValue(query);
      }

      mockCreateQueryBuilder.mockReturnValue(query as never);
      mockGetRawMany.mockResolvedValue(due);

      expect(await items.findDueServerTeardowns(now, 20)).toBe(due);
      expect(mockWhere).toHaveBeenCalledWith('item.teardown_next_at <= :now', { now });
      expect(mockAndWhere).toHaveBeenCalledWith('item.provider_reference IS NOT NULL');
      expect(query.limit).toHaveBeenCalledWith(20);
    });
  });
});
