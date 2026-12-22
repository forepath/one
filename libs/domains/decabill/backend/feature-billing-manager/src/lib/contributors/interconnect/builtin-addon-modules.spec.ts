import { createBuiltinAddonModules } from './builtin-addon-modules';

describe('Interconnect createBuiltinAddonModules', () => {
  it('is an integrated add-on that requires the Network Manager, with tab, navigation, config fields and settings', () => {
    const [module] = createBuiltinAddonModules();

    expect(module.key).toBe('interconnect');
    expect(module.requiredModules).toEqual([{ moduleKey: 'network-manager' }]);
    expect(module.integratedCatalogAddon).toEqual(
      expect.objectContaining({ key: 'interconnect', compatibleOsImages: expect.arrayContaining(['ubuntu>=22.04']) }),
    );
    expect(module.serviceTabs).toEqual([{ id: 'interconnect', label: 'Interconnect', order: 150 }]);
    expect(module.navigationEntries?.map((entry) => [entry.area, entry.id, entry.icon])).toEqual([
      ['customer', 'networks', 'diagram-3'],
      ['admin', 'networks', 'diagram-3'],
    ]);
    expect(module.configFields?.map((field) => [field.key, field.defaultValue])).toEqual([
      ['INTERCONNECT_CUSTOMER_ACCESS', 'write'],
      ['INTERCONNECT_UNINSTALL_ON_DEACTIVATION', 'false'],
    ]);
    expect(module.settings?.length).toBeGreaterThanOrEqual(20);
    expect(module.jobs).toEqual([]);
  });

  it('joins in the background, passes the teardown reason and exposes jobs, summary, metrics and readiness', async () => {
    const lifecycle = {
      provision: jest.fn(),
      teardown: jest.fn(),
      readiness: jest.fn().mockResolvedValue('pending'),
      summary: jest.fn().mockResolvedValue({ networkCount: 1 }),
    };
    const reconciler = { reconcileTenant: jest.fn() };
    const collectService = { collectTenant: jest.fn(), getMetrics: jest.fn().mockResolvedValue([]) };
    const [module] = createBuiltinAddonModules({
      lifecycle: lifecycle as never,
      reconciler: reconciler as never,
      collectService: collectService as never,
      readConfigDefaults: jest.fn().mockResolvedValue({ INTERCONNECT_UNINSTALL_ON_DEACTIVATION: 'true' }),
    });
    const ctx = {
      subscriptionId: 'sub-1',
      subscriptionItemId: 'item-1',
      addonId: 'addon-1',
      addonKey: 'interconnect',
      provider: 'hetzner',
    };

    await module.provision(ctx);
    expect(lifecycle.provision).toHaveBeenCalledWith('sub-1', 'item-1');

    await module.teardown({ ...ctx, teardownReason: 'deactivation' });
    expect(lifecycle.teardown).toHaveBeenLastCalledWith({
      subscriptionId: 'sub-1',
      itemId: 'item-1',
      reason: 'deactivation',
      configDefaults: { INTERCONNECT_UNINSTALL_ON_DEACTIVATION: 'true' },
    });
    await module.teardown({ ...ctx, teardownReason: 'subscription-teardown' });
    expect(lifecycle.teardown).toHaveBeenLastCalledWith(expect.objectContaining({ configDefaults: null }));

    expect(module.jobs?.map((job) => job.key)).toEqual(['reconcile-interconnect', 'collect-interconnect']);
    expect(await module.readiness?.(ctx)).toBe('pending');
    expect(await module.getServiceSummary?.({ ...ctx, subscriptionItemId: 'item-1' })).toEqual({ networkCount: 1 });
    await module.getMetrics?.(
      { ...ctx, subscriptionItemId: 'item-1' },
      { range: '24h', from: new Date(0), to: new Date(), stepSeconds: 60 },
    );
    expect(collectService.getMetrics).toHaveBeenCalledWith('sub-1', 'item-1', expect.anything());
  });
});
