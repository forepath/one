import { createBuiltinAddonModules } from './builtin-addon-modules';

describe('Update Manager add-on module', () => {
  function build() {
    const updateManager = {
      startToolingInstallInBackground: jest.fn(),
      startToolingUninstallInBackground: jest.fn(),
      // Live catalog flag of the add-on (ctx.addonId 'a' in these tests).
      uninstallOnDeactivationEnabled: jest.fn().mockResolvedValue(false),
      getServiceSummary: jest.fn().mockResolvedValue({ pendingCount: 2 }),
    };
    const collectService = { checkTenant: jest.fn(), syncRuns: jest.fn() };
    const [module] = createBuiltinAddonModules({
      updateManager: updateManager as never,
      collectService: collectService as never,
    });

    return { module, updateManager, collectService };
  }

  const ctx = {
    subscriptionId: 'sub',
    subscriptionItemId: 'item',
    addonId: 'a',
    addonKey: 'update-manager',
    provider: 'hetzner',
  };

  it('declares an integrated catalog add-on with tab, settings, config fields and jobs', () => {
    const { module } = build();

    expect(module.key).toBe('update-manager');
    expect(module.integratedCatalogAddon).toEqual(
      expect.objectContaining({ key: 'update-manager', compatibleOsImages: expect.arrayContaining(['ubuntu>=22.04']) }),
    );
    expect(module.serviceTabs).toEqual([{ id: 'update-manager', label: 'Update Manager', order: 130 }]);
    expect(module.configFields?.map((field) => field.key)).toEqual([
      'UPDATES_DEFAULT_AUTOMATIC',
      'UPDATES_UNINSTALL_ON_DEACTIVATION',
    ]);
    expect(module.settings?.map((setting) => setting.key)).toEqual([
      'BILLING_UPDATE_MANAGER_CHECK_INTERVAL',
      'BILLING_UPDATE_MANAGER_CHECK_CONCURRENCY',
      'BILLING_UPDATE_MANAGER_RUN_RETENTION_DAYS',
    ]);
    expect(module.jobs?.map((job) => job.key)).toEqual(['check-updates', 'sync-runs']);
  });

  it('installs the tooling on activation with the catalog add-on id (live config, not the order snapshot)', async () => {
    const { module, updateManager } = build();

    await module.provision({ ...ctx, configSnapshot: { UPDATES_DEFAULT_AUTOMATIC: 'all' } });

    expect(updateManager.startToolingInstallInBackground).toHaveBeenCalledWith({
      subscriptionId: 'sub',
      itemId: 'item',
      addonId: 'a',
      automaticUpdates: 'all',
    });
  });

  it('keeps the tooling on deactivation unless the live catalog flag says so and never touches the host on subscription teardown', async () => {
    const { module, updateManager } = build();

    // An order-time snapshot saying "true" does not count: the live catalog flag is false.
    await module.teardown({
      ...ctx,
      teardownReason: 'deactivation',
      configSnapshot: { UPDATES_UNINSTALL_ON_DEACTIVATION: 'true' },
    });
    expect(updateManager.uninstallOnDeactivationEnabled).toHaveBeenCalledWith('a');

    updateManager.uninstallOnDeactivationEnabled.mockResolvedValue(true);
    await module.teardown({ ...ctx, teardownReason: 'subscription-teardown' });
    expect(updateManager.startToolingUninstallInBackground).not.toHaveBeenCalled();

    await module.teardown({ ...ctx, teardownReason: 'deactivation' });
    expect(updateManager.startToolingUninstallInBackground).toHaveBeenCalledWith({
      subscriptionId: 'sub',
      itemId: 'item',
    });
  });

  it('exposes the cached summary', async () => {
    const { module } = build();

    await expect(module.getServiceSummary?.({ ...ctx, subscriptionItemId: 'item' })).resolves.toEqual({
      pendingCount: 2,
    });
  });
});
