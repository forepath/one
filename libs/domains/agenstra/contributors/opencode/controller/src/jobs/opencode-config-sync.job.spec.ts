import { opencodeConfigSyncJob, OpencodeConfigSyncRunner } from './opencode-config-sync.job';

describe('opencode-config-sync', () => {
  it('writes the configuration to one agent', async () => {
    const service = { syncTargetById: jest.fn() };

    await new OpencodeConfigSyncRunner(service as never).run({ targetId: 'p1' });
    expect(service.syncTargetById).toHaveBeenCalledWith('p1');
  });

  it('keeps its name and its ids, because waiting jobs are stored with them', () => {
    expect(opencodeConfigSyncJob.name).toBe('opencode-config-sync');
    expect(opencodeConfigSyncJob.id?.({ targetId: 't1' })).toEqual(['opencode-config:target', 't1']);
  });
});
