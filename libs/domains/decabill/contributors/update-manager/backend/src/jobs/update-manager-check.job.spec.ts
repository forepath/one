import { UpdateManagerCheckJob } from './update-manager-check.job';

describe('UpdateManagerCheckJob', () => {
  const now = new Date('2027-01-02T10:00:00Z');
  const ctx = { tenantId: 'default', now, source: 'addon' as const, sourceKey: 'update-manager' };
  const services = {
    findLiveProvisionedWithSshKey: jest.fn().mockResolvedValue([
      { id: 'item-1', subscriptionId: 'sub-1' },
      { id: 'item-2', subscriptionId: 'sub-2' },
    ]),
  };
  const subscriptionAddons = {
    findActiveBySubscriptionId: jest.fn(async (subscriptionId: string) =>
      subscriptionId === 'sub-1'
        ? [{ status: 'active', addon: { implementationType: 'module', moduleKey: 'update-manager' } }]
        : [],
    ),
  };
  const host = { canExecute: jest.fn().mockResolvedValue(true) };
  const runs = { deleteFinishedBefore: jest.fn() };
  const status = { checkItem: jest.fn() };
  const failures = { notifyCollectionFailed: jest.fn() };
  const check = new UpdateManagerCheckJob(
    services as never,
    subscriptionAddons as never,
    host as never,
    runs as never,
    status as never,
    failures as never,
    { runRetentionDays: 90, checkConcurrency: 3 } as never,
  );

  it('checks services with the active add-on and applies the retention', async () => {
    status.checkItem.mockRejectedValueOnce(new Error('down'));
    await check.run(ctx as never);

    expect(runs.deleteFinishedBefore).toHaveBeenCalledWith(new Date('2026-10-04T10:00:00Z'));
    expect(status.checkItem).toHaveBeenCalledTimes(1);
    expect(status.checkItem).toHaveBeenCalledWith(expect.objectContaining({ id: 'item-1' }), 90);
    expect(failures.notifyCollectionFailed).toHaveBeenCalledWith('sub-1', 'item-1', expect.any(Error));
  });
});
