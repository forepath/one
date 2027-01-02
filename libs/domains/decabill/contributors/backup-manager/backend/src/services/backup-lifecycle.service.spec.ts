import { BackupLifecycleService } from './backup-lifecycle.service';

describe('BackupLifecycleService', () => {
  const item = { id: 'item-1', displayName: 'Shop' };
  const ctx = { subscriptionId: 'sub-1', subscriptionItemId: 'item-1', addonId: 'addon-1' };

  function build(uninstall = 'false') {
    const catalog = {
      findById: jest.fn(async () => ({ configDefaultValues: { BACKUPS_UNINSTALL_ON_DEACTIVATION: uninstall } })),
    };
    const restores = { countOpen: jest.fn(async () => 0) };
    const plans = { createDefaultPlan: jest.fn(), end: jest.fn() };
    const queue = { cancelRun: jest.fn(async () => true) };
    const setup = { install: jest.fn(async () => true), uninstall: jest.fn(async () => undefined) };
    const service = new BackupLifecycleService(
      { findById: async () => ({ id: 'sub-1', userId: 'user-1' }) } as never,
      { findByIdAndSubscriptionId: async () => item } as never,
      catalog as never,
      { listByItem: async () => [{ id: 'plan-1' }] } as never,
      {
        listByStatus: async (status: string) => [
          { id: status, subscriptionItemId: 'item-1' },
          { id: 'other', subscriptionItemId: 'item-2' },
        ],
      } as never,
      restores as never,
      plans as never,
      queue as never,
      setup as never,
    );

    return { service, restores, plans, queue, setup };
  }

  it('starts with a nightly plan and installs the tools', async () => {
    const { service, plans, setup } = build();

    await service.provision(ctx);

    expect(plans.createDefaultPlan).toHaveBeenCalledWith(
      expect.objectContaining({ item, ownerUserId: 'user-1', serviceName: 'Shop' }),
    );
    expect(setup.install).toHaveBeenCalledWith(item);
    await expect(service.provision({ ...ctx, subscriptionItemId: undefined })).rejects.toThrow();
  });

  it('stays while a restore runs', async () => {
    const { service, restores } = build();

    await expect(service.canDeactivate(ctx as never)).resolves.toEqual({ allowed: true });
    restores.countOpen.mockResolvedValue(1);
    await expect(service.canDeactivate(ctx as never)).resolves.toMatchObject({
      allowed: false,
      code: 'backup_restore_running',
    });
  });

  it('ends the plans and only the open backups of this service, and keeps the tools', async () => {
    const { service, plans, queue, setup } = build();

    await service.teardown(ctx);

    expect((queue.cancelRun.mock.calls as unknown as Array<[{ id: string }]>).map(([{ id }]) => id)).toEqual([
      'queued',
      'running',
    ]);
    expect(plans.end).toHaveBeenCalledWith({ id: 'plan-1' });
    expect(setup.uninstall).not.toHaveBeenCalled();
  });

  it('removes the tools when the catalog says so, but not from a server that ends', async () => {
    const { service, setup } = build('true');

    await service.teardown({ ...ctx, teardownReason: 'subscription-teardown' });
    expect(setup.uninstall).not.toHaveBeenCalled();
    await service.teardown(ctx);
    expect(setup.uninstall).toHaveBeenCalledWith(item);
  });
});
