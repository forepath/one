import type { UpdateManagerRunEntity } from '../entities/update-manager-run.entity';

import { UpdateManagerCollectService } from './update-manager-collect.service';

describe('UpdateManagerCollectService', () => {
  const ctx = { tenantId: 'default', now: new Date(), source: 'addon' as const, sourceKey: 'update-manager' };

  function setup() {
    const items = [
      { id: 'item-1', subscriptionId: 'sub-1' },
      { id: 'item-2', subscriptionId: 'sub-2' },
    ];
    const subscriptionItemsRepository = {
      findLiveProvisionedWithSshKey: jest.fn().mockResolvedValue(items),
      findByIdAndSubscriptionId: jest.fn(),
    };
    const subscriptionAddonsRepository = {
      findActiveBySubscriptionId: jest
        .fn()
        .mockImplementation(async (subscriptionId: string) =>
          subscriptionId === 'sub-1'
            ? [{ status: 'active', addon: { implementationType: 'module', moduleKey: 'update-manager' } }]
            : [],
        ),
    };
    const nodeExecution = { canExecute: jest.fn().mockResolvedValue(true) };
    const runsRepository = { deleteFinishedBefore: jest.fn(), findRunning: jest.fn().mockResolvedValue([]) };
    const updateManagerService = {
      checkItem: jest.fn().mockResolvedValue(undefined),
      notifyCollectionFailed: jest.fn(),
      syncRunsForItem: jest.fn(),
      failRun: jest.fn(),
    };
    const service = new UpdateManagerCollectService(
      subscriptionItemsRepository as never,
      subscriptionAddonsRepository as never,
      nodeExecution as never,
      runsRepository as never,
      updateManagerService as never,
    );

    return { service, subscriptionItemsRepository, runsRepository, updateManagerService, nodeExecution };
  }

  it('checks services with the active add-on and applies the retention', async () => {
    const { service, updateManagerService, runsRepository } = setup();

    updateManagerService.checkItem.mockRejectedValueOnce(new Error('down'));
    await service.checkTenant(ctx);

    expect(runsRepository.deleteFinishedBefore).toHaveBeenCalled();
    expect(updateManagerService.checkItem).toHaveBeenCalledTimes(1);
    expect(updateManagerService.checkItem).toHaveBeenCalledWith(expect.objectContaining({ id: 'item-1' }), 90);
    expect(updateManagerService.notifyCollectionFailed).toHaveBeenCalledWith('sub-1', 'item-1', expect.any(Error));
  });

  it('syncs running runs per item and fails runs of vanished services', async () => {
    const { service, runsRepository, subscriptionItemsRepository, updateManagerService } = setup();
    const run = (id: string, itemId: string) =>
      ({ id, subscriptionItemId: itemId, subscriptionId: 'sub-1', startedAt: new Date() }) as UpdateManagerRunEntity;

    runsRepository.findRunning.mockResolvedValue([run('r1', 'item-1'), run('r2', 'item-1'), run('r3', 'gone')]);
    subscriptionItemsRepository.findByIdAndSubscriptionId.mockImplementation(async (itemId: string) =>
      itemId === 'item-1' ? { id: 'item-1' } : null,
    );

    await service.syncRuns(ctx);

    expect(updateManagerService.syncRunsForItem).toHaveBeenCalledWith({ id: 'item-1' }, [
      expect.objectContaining({ id: 'r1' }),
      expect.objectContaining({ id: 'r2' }),
    ]);
    expect(updateManagerService.failRun).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'r3' }),
      expect.any(String),
    );
  });
});
