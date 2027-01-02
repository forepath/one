import { InterconnectAddon } from './interconnect.addon';

describe('InterconnectAddon', () => {
  const lifecycle = {
    canDeactivate: jest.fn().mockResolvedValue({ allowed: true }),
    readiness: jest.fn().mockResolvedValue('pending'),
    provision: jest.fn().mockResolvedValue(undefined),
    teardown: jest.fn().mockResolvedValue(undefined),
  };
  const catalog = {
    findById: jest.fn().mockResolvedValue({ configDefaultValues: { INTERCONNECT_CUSTOMER_ACCESS: 'read' } }),
  };
  const addon = new InterconnectAddon(lifecycle as never, catalog as never);
  const ctx = {
    subscriptionId: 'sub-1',
    subscriptionItemId: 'item-1',
    addonId: 'addon-1',
    addonKey: 'interconnect',
    provider: 'hetzner',
  };

  beforeEach(() => jest.clearAllMocks());

  it('is an integrated add-on with its settings and the built-in images', () => {
    expect(addon.key).toBe('interconnect');
    expect(addon.integratedCatalogAddon).toEqual(
      expect.objectContaining({
        key: 'interconnect',
        name: 'Interconnect',
        compatibleOsImages: expect.arrayContaining(['ubuntu>=22.04', 'debian>=12']),
      }),
    );
    expect(addon.configFields?.map((field) => [field.key, field.defaultValue, field.showInOrderForm])).toEqual([
      ['INTERCONNECT_CUSTOMER_ACCESS', 'write', false],
      ['INTERCONNECT_UNINSTALL_ON_DEACTIVATION', 'false', false],
    ]);
  });

  it('joins in the background on activation', async () => {
    await addon.provision(ctx);

    expect(lifecycle.provision).toHaveBeenCalledWith('sub-1', 'item-1');
  });

  it('asks whether other add-ons still need the server', async () => {
    await expect(addon.guards?.canDeactivate?.(ctx as never)).resolves.toEqual({ allowed: true });
    expect(lifecycle.canDeactivate).toHaveBeenCalledWith(ctx);
  });

  it('asks the catalog for its settings only on deactivation', async () => {
    await addon.teardown({ ...ctx, teardownReason: 'deactivation' });

    expect(lifecycle.teardown).toHaveBeenLastCalledWith({
      subscriptionId: 'sub-1',
      itemId: 'item-1',
      reason: 'deactivation',
      configDefaults: { INTERCONNECT_CUSTOMER_ACCESS: 'read' },
    });

    await addon.teardown({ ...ctx, teardownReason: 'subscription-teardown' });

    expect(lifecycle.teardown).toHaveBeenLastCalledWith(
      expect.objectContaining({ reason: 'subscription-teardown', configDefaults: null }),
    );
    expect(catalog.findById).toHaveBeenCalledTimes(1);
  });

  it('lets add-ons that build on it wait for the tooling', async () => {
    await expect(addon.readiness(ctx)).resolves.toBe('pending');
    await expect(addon.readiness({ ...ctx, subscriptionItemId: undefined })).resolves.toBe('ready');
  });
});
