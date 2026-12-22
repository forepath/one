import { createBuiltinAddonModules } from './builtin-addon-modules';

describe('Network Manager createBuiltinAddonModules', () => {
  it('is an integrated add-on with config fields, settings, tab and the built-in OS compatibility', () => {
    const [module] = createBuiltinAddonModules();

    expect(module.key).toBe('network-manager');
    expect(module.integratedCatalogAddon).toEqual(
      expect.objectContaining({
        key: 'network-manager',
        name: 'Network Manager',
        compatibleOsImages: expect.arrayContaining(['ubuntu>=22.04', 'debian>=12']),
      }),
    );
    expect(module.serviceTabs).toEqual([{ id: 'network-manager', label: 'Network Manager', order: 140 }]);
    expect(module.configFields?.map((field) => [field.key, field.defaultValue])).toEqual([
      ['NETWORK_CUSTOMER_ACCESS', 'write'],
      ['NETWORK_ROLLBACK_SECONDS', '120'],
      ['NETWORK_UNINSTALL_ON_DEACTIVATION', 'false'],
    ]);
    expect(module.settings?.map((setting) => setting.key)).toEqual([
      'BILLING_NETWORK_MANAGER_COLLECT_INTERVAL',
      'BILLING_NETWORK_MANAGER_COLLECT_CONCURRENCY',
      'BILLING_NETWORK_MANAGER_CHANGE_RETENTION_DAYS',
    ]);
    expect(module.jobs).toEqual([]);
  });

  it('starts the install on activation and passes the teardown reason', async () => {
    const networkManager = { startProvisionInstall: jest.fn(), teardown: jest.fn() };
    const readConfigDefaults = jest.fn().mockResolvedValue({ NETWORK_UNINSTALL_ON_DEACTIVATION: 'true' });
    const collectService = { collectTenant: jest.fn() };
    const [module] = createBuiltinAddonModules({
      networkManager: networkManager as never,
      collectService: collectService as never,
      readConfigDefaults,
    });
    const ctx = {
      subscriptionId: 'sub-1',
      subscriptionItemId: 'item-1',
      addonId: 'addon-1',
      addonKey: 'network-manager',
      provider: 'hetzner',
    };

    await module.provision(ctx);
    expect(networkManager.startProvisionInstall).toHaveBeenCalledWith('sub-1', 'item-1');

    await module.teardown({ ...ctx, teardownReason: 'deactivation' });
    expect(networkManager.teardown).toHaveBeenLastCalledWith({
      subscriptionId: 'sub-1',
      itemId: 'item-1',
      reason: 'deactivation',
      configDefaults: { NETWORK_UNINSTALL_ON_DEACTIVATION: 'true' },
    });

    await module.teardown({ ...ctx, teardownReason: 'subscription-teardown' });
    expect(networkManager.teardown).toHaveBeenLastCalledWith(
      expect.objectContaining({ reason: 'subscription-teardown', configDefaults: null }),
    );
    expect(readConfigDefaults).toHaveBeenCalledTimes(1);
    expect(module.jobs?.[0]).toMatchObject({ key: 'collect-network', intervalMs: 900_000 });
  });

  it('summarizes the cached state', async () => {
    const summariesRepository = {
      findByItemId: jest.fn().mockResolvedValue({
        toolingInstalled: true,
        firewallBackend: 'ufw',
        ruleCount: 4,
        interfaceCount: 2,
        dockerDetected: false,
        lastCollectedAt: '2026-12-21T10:00:00.000Z',
      }),
    };
    const [module] = createBuiltinAddonModules({ summariesRepository: summariesRepository as never });

    await expect(
      module.getServiceSummary?.({
        subscriptionId: 's',
        subscriptionItemId: 'i',
        addonId: 'a',
        addonKey: 'k',
        provider: 'p',
      }),
    ).resolves.toEqual({
      toolingInstalled: true,
      firewallBackend: 'ufw',
      ruleCount: 4,
      interfaceCount: 2,
      lastCollectedAt: '2026-12-21T10:00:00.000Z',
    });
  });

  it('reports the readiness of the tooling (dependents wait for it)', async () => {
    const networkManager = { readiness: jest.fn().mockResolvedValue('pending') };
    const [module] = createBuiltinAddonModules({ networkManager: networkManager as never });
    const ctx = { subscriptionId: 'sub-1', addonId: 'addon-1', addonKey: 'network-manager', provider: 'hetzner' };

    await expect(module.readiness?.({ ...ctx, subscriptionItemId: 'item-1' })).resolves.toBe('pending');
    expect(networkManager.readiness).toHaveBeenCalledWith('sub-1', 'item-1');
    await expect(module.readiness?.(ctx)).resolves.toBe('ready');
  });
});
