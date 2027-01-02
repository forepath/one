import { ApplicationStoreSyncJob } from './application-store-sync.job';

describe('ApplicationStoreSyncJob', () => {
  it('reads the repositories that are due', async () => {
    const sync = { syncDue: jest.fn().mockResolvedValue(undefined) };

    await new ApplicationStoreSyncJob(sync as never).run();

    expect(sync.syncDue).toHaveBeenCalledTimes(1);
  });
});
