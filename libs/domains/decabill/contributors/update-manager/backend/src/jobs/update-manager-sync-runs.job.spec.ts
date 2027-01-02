import type { UpdateManagerRunEntity } from '../entities/update-manager-run.entity';

import { UpdateManagerSyncRunsJob } from './update-manager-sync-runs.job';

describe('UpdateManagerSyncRunsJob', () => {
  const now = new Date();
  const ctx = { tenantId: 'default', now, source: 'addon' as const, sourceKey: 'update-manager' };
  const services = {
    findByIdAndSubscriptionId: jest.fn(async (itemId: string) => (itemId === 'item-1' ? { id: 'item-1' } : null)),
  };
  const host = { canExecute: jest.fn() };
  const runsRepository = { listRunning: jest.fn() };
  const runs = { syncRunsForItem: jest.fn(), failRun: jest.fn() };
  const sync = new UpdateManagerSyncRunsJob(services as never, host as never, runsRepository as never, runs as never);
  const run = (id: string, itemId: string, startedAt = now) =>
    ({ id, subscriptionItemId: itemId, subscriptionId: 'sub-1', startedAt }) as UpdateManagerRunEntity;

  beforeEach(() => {
    jest.clearAllMocks();
    host.canExecute.mockResolvedValue(true);
  });

  it('syncs running runs per item and fails runs of vanished services', async () => {
    runsRepository.listRunning.mockResolvedValue([run('r1', 'item-1'), run('r2', 'item-1'), run('r3', 'gone')]);

    await sync.run(ctx as never);

    expect(runs.syncRunsForItem).toHaveBeenCalledWith({ id: 'item-1' }, [
      expect.objectContaining({ id: 'r1' }),
      expect.objectContaining({ id: 'r2' }),
    ]);
    expect(runs.failRun).toHaveBeenCalledTimes(1);
    expect(runs.failRun).toHaveBeenCalledWith(expect.objectContaining({ id: 'r3' }), expect.any(String));
  });

  it('waits a day for a server that cannot be reached', async () => {
    const twoDaysAgo = new Date(now.getTime() - 2 * 86_400_000);

    host.canExecute.mockResolvedValue(false);
    runsRepository.listRunning.mockResolvedValue([run('new', 'item-1'), run('old', 'item-1', twoDaysAgo)]);

    await sync.run(ctx as never);

    expect(runs.failRun).toHaveBeenCalledTimes(1);
    expect(runs.failRun).toHaveBeenCalledWith(expect.objectContaining({ id: 'old' }), expect.any(String));
  });
});
