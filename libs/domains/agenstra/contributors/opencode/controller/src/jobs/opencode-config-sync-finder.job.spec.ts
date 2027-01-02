import { OpencodeConfigSyncFinder } from './opencode-config-sync-finder.job';

describe('OpencodeConfigSyncFinder', () => {
  const env = { ...process.env };

  afterEach(() => {
    process.env = { ...env };
  });

  it('lets waiting agents go ahead of those with an old configuration', async () => {
    const service = {
      listPendingTargetIds: jest.fn(async () => ['p1']),
      reconcileOutdatedSyncedTargets: jest.fn(async () => ['p1', 'o1', 'o2']),
    };

    process.env['OPENCODE_CONFIG_SYNC_BATCH_SIZE'] = '2';
    await expect(new OpencodeConfigSyncFinder(service as never).find()).resolves.toEqual([
      { targetId: 'p1' },
      { targetId: 'o1' },
    ]);
    expect(service.reconcileOutdatedSyncedTargets).toHaveBeenCalledWith(1);

    process.env['OPENCODE_CONFIG_SYNC_BATCH_SIZE'] = '1';
    await new OpencodeConfigSyncFinder(service as never).find();
    expect(service.reconcileOutdatedSyncedTargets).toHaveBeenCalledTimes(1);
  });
});
