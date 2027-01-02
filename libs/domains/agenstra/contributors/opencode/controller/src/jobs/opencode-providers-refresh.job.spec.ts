import { opencodeProvidersRefreshJob, OpencodeProvidersRefreshRunner } from './opencode-providers-refresh.job';

describe('opencode-providers.refresh', () => {
  it('loads the catalog again', async () => {
    const service = { refreshFromModelsDev: jest.fn() };

    await new OpencodeProvidersRefreshRunner(service as never).run();

    expect(service.refreshFromModelsDev).toHaveBeenCalledTimes(1);
  });

  it('runs only once at a time', () => {
    expect(opencodeProvidersRefreshJob.name).toBe('opencode-providers.refresh');
    expect(opencodeProvidersRefreshJob.lock?.({})).toBe('opencode-providers-refresh');
  });
});
