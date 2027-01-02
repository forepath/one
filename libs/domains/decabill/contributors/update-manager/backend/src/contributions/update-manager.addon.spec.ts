import { UpdateManagerAddon } from './update-manager.addon';

describe('UpdateManagerAddon', () => {
  function build() {
    const setup = {
      startInstall: jest.fn(),
      startUninstall: jest.fn(),
      // Live catalog flag of the add-on (ctx.addonId 'a' in these tests).
      isUninstallOnDeactivation: jest.fn().mockResolvedValue(false),
    };

    return { module: new UpdateManagerAddon(setup as never), setup };
  }

  const ctx = {
    subscriptionId: 'sub',
    subscriptionItemId: 'item',
    addonId: 'a',
    addonKey: 'update-manager',
    provider: 'hetzner',
  };

  it('declares an integrated catalog add-on with config fields', () => {
    const { module } = build();

    expect(module.key).toBe('update-manager');
    expect(module.integratedCatalogAddon).toEqual(
      expect.objectContaining({ key: 'update-manager', compatibleOsImages: expect.arrayContaining(['ubuntu>=22.04']) }),
    );
    expect(module.configFields?.map((field) => field.key)).toEqual([
      'UPDATES_DEFAULT_AUTOMATIC',
      'UPDATES_UNINSTALL_ON_DEACTIVATION',
    ]);
  });

  it('installs the tooling on activation with the catalog add-on id (live config, not the order snapshot)', async () => {
    const { module, setup } = build();

    await module.provision({ ...ctx, configSnapshot: { UPDATES_DEFAULT_AUTOMATIC: 'all' } });

    expect(setup.startInstall).toHaveBeenCalledWith({
      subscriptionId: 'sub',
      itemId: 'item',
      addonId: 'a',
      automaticUpdates: 'all',
    });
  });

  it('keeps the tooling on deactivation unless the live catalog flag says so and never touches the host on subscription teardown', async () => {
    const { module, setup } = build();

    // An order-time snapshot saying "true" does not count: the live catalog flag is false.
    await module.teardown({
      ...ctx,
      teardownReason: 'deactivation',
      configSnapshot: { UPDATES_UNINSTALL_ON_DEACTIVATION: 'true' },
    });
    expect(setup.isUninstallOnDeactivation).toHaveBeenCalledWith('a');

    setup.isUninstallOnDeactivation.mockResolvedValue(true);
    await module.teardown({ ...ctx, teardownReason: 'subscription-teardown' });
    expect(setup.startUninstall).not.toHaveBeenCalled();

    await module.teardown({ ...ctx, teardownReason: 'deactivation' });
    expect(setup.startUninstall).toHaveBeenCalledWith({
      subscriptionId: 'sub',
      itemId: 'item',
    });
  });
});
