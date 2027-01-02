import { ApplicationStoreReconcileJob } from './application-store-reconcile.job';

describe('ApplicationStoreReconcileJob', () => {
  it('continues the changes on servers and in swarms', async () => {
    const servers = { reconcileTenant: jest.fn().mockResolvedValue(undefined) };
    const swarms = { reconcileTenant: jest.fn().mockResolvedValue(undefined) };

    await new ApplicationStoreReconcileJob(servers as never, swarms as never).run();

    expect(servers.reconcileTenant).toHaveBeenCalledTimes(1);
    expect(swarms.reconcileTenant).toHaveBeenCalledTimes(1);
  });
});
