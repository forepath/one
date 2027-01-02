import { InterconnectReconcileJob } from './interconnect-reconcile.job';

it('InterconnectReconcileJob brings the servers of the tenant in line', async () => {
  const joins = { reconcileTenant: jest.fn().mockResolvedValue(undefined) };

  await new InterconnectReconcileJob(joins as never).run();

  expect(joins.reconcileTenant).toHaveBeenCalledTimes(1);
});
