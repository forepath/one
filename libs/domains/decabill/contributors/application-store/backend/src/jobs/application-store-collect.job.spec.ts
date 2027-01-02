import { ApplicationStoreCollectJob } from './application-store-collect.job';

describe('ApplicationStoreCollectJob', () => {
  it('looks at the applications on servers and in swarms', async () => {
    const lifecycle = { collectTenant: jest.fn().mockResolvedValue(undefined) };
    const swarms = { collectTenant: jest.fn().mockResolvedValue(undefined) };

    await new ApplicationStoreCollectJob(lifecycle as never, swarms as never).run();

    expect(lifecycle.collectTenant).toHaveBeenCalledTimes(1);
    expect(swarms.collectTenant).toHaveBeenCalledTimes(1);
  });
});
