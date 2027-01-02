import { NetworkManagerCollectJob } from './network-manager-collect.job';

describe('NetworkManagerCollectJob', () => {
  const items = { findLiveProvisionedWithSshKey: jest.fn() };
  const addons = { findActiveBySubscriptionId: jest.fn() };
  const changes = { deleteFinishedOlderThan: jest.fn().mockResolvedValue(undefined) };
  const nodeExecution = { canExecute: jest.fn().mockResolvedValue(true) };
  const overview = { collectItem: jest.fn() };
  const failures = { notifyCollectionFailed: jest.fn() };
  const ipsCollect = { collectItem: jest.fn().mockResolvedValue(undefined) };
  const job = new NetworkManagerCollectJob(
    items as never,
    addons as never,
    changes as never,
    nodeExecution as never,
    overview as never,
    failures as never,
    ipsCollect as never,
  );
  const now = new Date('2026-12-21T12:00:00.000Z');

  beforeEach(() => jest.clearAllMocks());

  it('collects services with the add-on and prunes the history tenant-wide', async () => {
    items.findLiveProvisionedWithSshKey.mockResolvedValue([
      { id: 'item-1', subscriptionId: 'sub-1', providerReference: 'srv-1' },
      { id: 'item-2', subscriptionId: 'sub-2', providerReference: 'srv-2' },
      { id: 'item-3', subscriptionId: 'sub-1', providerReference: '' },
    ]);
    addons.findActiveBySubscriptionId.mockImplementation(async (subscriptionId: string) =>
      subscriptionId === 'sub-1'
        ? [{ status: 'active', addon: { implementationType: 'module', moduleKey: 'network-manager' } }]
        : [],
    );
    overview.collectItem.mockRejectedValueOnce(new Error('unreachable'));

    await job.run({ tenantId: 'default', now, source: 'addon', sourceKey: 'network-manager' });

    expect(overview.collectItem).toHaveBeenCalledTimes(1);
    expect(overview.collectItem).toHaveBeenCalledWith(expect.objectContaining({ id: 'item-1' }));
    expect(failures.notifyCollectionFailed).toHaveBeenCalledWith('sub-1', 'item-1', expect.any(Error));
    expect(changes.deleteFinishedOlderThan).toHaveBeenCalledWith(new Date(now.getTime() - 90 * 86_400_000));
  });

  it('collects IDS / IPS with the same state; its failure is not a failed collection', async () => {
    const state = { sshPorts: [22] };

    items.findLiveProvisionedWithSshKey.mockResolvedValue([
      { id: 'item-1', subscriptionId: 'sub-1', providerReference: 'srv-1' },
    ]);
    addons.findActiveBySubscriptionId.mockResolvedValue([
      { status: 'active', addon: { implementationType: 'module', moduleKey: 'network-manager' } },
    ]);
    overview.collectItem.mockResolvedValue(state);
    ipsCollect.collectItem.mockRejectedValueOnce(new Error('no answer'));

    await job.run({ tenantId: 'default', now, source: 'addon', sourceKey: 'network-manager' });

    expect(ipsCollect.collectItem).toHaveBeenCalledWith(expect.objectContaining({ id: 'item-1' }), state);
    expect(failures.notifyCollectionFailed).not.toHaveBeenCalled();
  });

  it('prunes even when no service has the add-on any more', async () => {
    items.findLiveProvisionedWithSshKey.mockResolvedValue([]);

    await job.run({ tenantId: 'default', now, source: 'addon', sourceKey: 'network-manager' });

    expect(changes.deleteFinishedOlderThan).toHaveBeenCalledTimes(1);
  });
});
