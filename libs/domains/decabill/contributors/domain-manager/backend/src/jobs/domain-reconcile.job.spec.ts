import { DomainReconcileJob } from './domain-reconcile.job';

describe('DomainReconcileJob', () => {
  it('runs for the current tenant', async () => {
    const runDue = jest.fn().mockResolvedValue(undefined);

    await new DomainReconcileJob({ runDue } as never).run();

    expect(runDue).toHaveBeenCalledWith();
  });
});
