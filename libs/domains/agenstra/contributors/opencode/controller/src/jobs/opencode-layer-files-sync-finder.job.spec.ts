import { OpencodeLayerFilesSyncFinder } from './opencode-layer-files-sync-finder.job';

describe('OpencodeLayerFilesSyncFinder', () => {
  it('hands out one job each, as many as the setting allows', async () => {
    const service = { listPendingTargetIds: jest.fn(async () => ['a', 'b']) };

    await expect(new OpencodeLayerFilesSyncFinder(service as never).find()).resolves.toEqual([
      { targetId: 'a' },
      { targetId: 'b' },
    ]);
    expect(service.listPendingTargetIds).toHaveBeenCalledWith(20);
  });
});
