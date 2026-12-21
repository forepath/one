import { AntivirusCollectService, parseAntivirusConcurrency } from './antivirus-collect.service';

describe('AntivirusCollectService', () => {
  const items = { findLiveProvisionedWithSshKey: jest.fn() };
  const addons = { findActiveBySubscriptionId: jest.fn() };
  const antivirus = { pruneTenant: jest.fn(), collectItem: jest.fn(), notifyCollectionFailed: jest.fn() };
  const service = new AntivirusCollectService(items as never, addons as never, antivirus as never);
  const ctx = { tenantId: 't', now: new Date(), source: 'addon' as const, sourceKey: 'antivirus' };

  beforeEach(() => jest.clearAllMocks());

  it('prunes tenant-wide even without eligible services', async () => {
    items.findLiveProvisionedWithSshKey.mockResolvedValue([]);

    await service.collectTenant(ctx);

    expect(antivirus.pruneTenant).toHaveBeenCalledTimes(1);
    expect(antivirus.collectItem).not.toHaveBeenCalled();
  });

  it('collects services with an active Antivirus add-on and reports failures', async () => {
    const base = { providerReference: 'srv', sshPrivateKey: 'KEY', serverInfoSnapshot: { publicIp: '1.2.3.4' } };

    items.findLiveProvisionedWithSshKey.mockResolvedValue([
      { ...base, id: 'i-1', subscriptionId: 's-1' },
      { ...base, id: 'i-2', subscriptionId: 's-2' },
      { ...base, id: 'i-3', subscriptionId: 's-3', serverInfoSnapshot: { publicIp: 'evil;host' } },
    ]);
    addons.findActiveBySubscriptionId.mockImplementation(async (subscriptionId: string) =>
      subscriptionId === 's-2'
        ? []
        : [{ status: 'active', addon: { implementationType: 'module', moduleKey: 'antivirus' } }],
    );
    antivirus.collectItem.mockRejectedValue(new Error('down'));

    await service.collectTenant(ctx);

    expect(antivirus.collectItem).toHaveBeenCalledTimes(1);
    expect(antivirus.notifyCollectionFailed).toHaveBeenCalledWith('s-1', 'i-1', expect.any(Error));
  });

  it('bounds the concurrency', () => {
    expect(parseAntivirusConcurrency('5')).toBe(5);
    expect(parseAntivirusConcurrency('0')).toBe(3);
    expect(parseAntivirusConcurrency('999')).toBe(64);
    expect(parseAntivirusConcurrency(undefined)).toBe(3);
  });
});
