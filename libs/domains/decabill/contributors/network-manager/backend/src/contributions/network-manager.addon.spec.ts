import { NetworkManagerAddon } from './network-manager.addon';

describe('NetworkManagerAddon', () => {
  const order: string[] = [];
  const setup = {
    getReadiness: jest.fn().mockResolvedValue('pending'),
    startProvisionInstall: jest.fn(async () => void order.push('install')),
    teardown: jest.fn(async () => void order.push('network')),
  };
  const ipsSetup = {
    cancelRemoval: jest.fn(async () => void order.push('cancel')),
    teardown: jest.fn(async () => void order.push('ips')),
  };
  const catalog = {
    findById: jest.fn().mockResolvedValue({ configDefaultValues: { NETWORK_UNINSTALL_ON_DEACTIVATION: 'true' } }),
  };
  const addon = new NetworkManagerAddon(setup as never, ipsSetup as never, catalog as never);
  const ctx = {
    subscriptionId: 'sub-1',
    subscriptionItemId: 'item-1',
    addonId: 'addon-1',
    addonKey: 'network-manager',
    provider: 'hetzner',
  };

  beforeEach(() => {
    jest.clearAllMocks();
    order.length = 0;
  });

  it('is an integrated add-on with its settings and the built-in images', () => {
    expect(addon.key).toBe('network-manager');
    expect(addon.integratedCatalogAddon).toEqual(
      expect.objectContaining({
        key: 'network-manager',
        name: 'Network',
        compatibleOsImages: expect.arrayContaining(['ubuntu>=22.04', 'debian>=12']),
      }),
    );
    expect(addon.configFields?.map((field) => [field.key, field.defaultValue, field.showInOrderForm])).toEqual([
      ['NETWORK_CUSTOMER_ACCESS', 'write', false],
      ['NETWORK_ROLLBACK_SECONDS', '120', false],
      ['NETWORK_UNINSTALL_ON_DEACTIVATION', 'false', false],
    ]);
  });

  it('drops a waiting removal and installs the tooling on activation', async () => {
    await addon.provision(ctx);

    expect(order).toEqual(['cancel', 'install']);
    expect(setup.startProvisionInstall).toHaveBeenCalledWith('sub-1', 'item-1');
  });

  it('ends IDS / IPS first, and asks the catalog only on deactivation', async () => {
    await addon.teardown({ ...ctx, teardownReason: 'deactivation' });

    expect(order).toEqual(['ips', 'network']);
    expect(setup.teardown).toHaveBeenLastCalledWith({
      subscriptionId: 'sub-1',
      itemId: 'item-1',
      reason: 'deactivation',
      configDefaults: { NETWORK_UNINSTALL_ON_DEACTIVATION: 'true' },
    });

    await addon.teardown({ ...ctx, teardownReason: 'subscription-teardown' });

    expect(ipsSetup.teardown).toHaveBeenLastCalledWith(
      expect.objectContaining({ reason: 'subscription-teardown', configDefaults: null }),
    );
    expect(catalog.findById).toHaveBeenCalledTimes(1);
  });

  it('lets add-ons that build on it wait for the tooling', async () => {
    await expect(addon.readiness(ctx)).resolves.toBe('pending');
    expect(setup.getReadiness).toHaveBeenCalledWith('sub-1', 'item-1');
    await expect(addon.readiness({ ...ctx, subscriptionItemId: undefined })).resolves.toBe('ready');
  });
});
