import { opencodeLayerFilesSyncJob, OpencodeLayerFilesSyncRunner } from './opencode-layer-files-sync.job';

describe('opencode-layer-files-sync', () => {
  it('writes the files to one agent', async () => {
    const service = { syncTargetById: jest.fn() };

    await new OpencodeLayerFilesSyncRunner(service as never).run({ targetId: 'a' });
    expect(service.syncTargetById).toHaveBeenCalledWith('a');
  });

  it('keeps its name and its ids, because waiting jobs are stored with them', () => {
    expect(opencodeLayerFilesSyncJob.name).toBe('opencode-layer-files-sync');
    expect(opencodeLayerFilesSyncJob.id?.({ targetId: 't1' })).toEqual(['opencode-layer-files:target', 't1']);
  });
});
