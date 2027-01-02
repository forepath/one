import { BUILTIN_PROVISIONING_COMPATIBLE_OS_IMAGES } from '@forepath/decabill/backend/util-contributor-host';

import { ApplicationStoreAddon } from './application-store.addon';

describe('ApplicationStoreAddon', () => {
  const setup = () => {
    const lifecycle = {
      canDeactivate: jest.fn().mockResolvedValue({ allowed: true }),
      provision: jest.fn().mockResolvedValue(undefined),
      teardown: jest.fn().mockResolvedValue(undefined),
    };

    return { lifecycle, addon: new ApplicationStoreAddon(lifecycle as never) };
  };

  it('is an integrated add-on for the systems Decabill can set up', () => {
    const { addon } = setup();

    expect(addon.key).toBe('application-store');
    expect(addon.integratedCatalogAddon).toEqual(
      expect.objectContaining({
        key: 'application-store',
        name: 'Application Store',
        compatibleOsImages: BUILTIN_PROVISIONING_COMPATIBLE_OS_IMAGES,
      }),
    );
  });

  it('leaves the work to the lifecycle', async () => {
    const { addon, lifecycle } = setup();
    const ctx = { subscriptionId: 'sub-1', subscriptionItemId: 'item-1', teardownReason: 'deactivation' } as never;

    await expect(addon.guards?.canDeactivate?.(ctx)).resolves.toEqual({ allowed: true });
    await addon.provision();
    await addon.teardown(ctx);

    expect(lifecycle.canDeactivate).toHaveBeenCalledWith(ctx);
    expect(lifecycle.provision).toHaveBeenCalledTimes(1);
    expect(lifecycle.teardown).toHaveBeenCalledWith({
      subscriptionId: 'sub-1',
      itemId: 'item-1',
      reason: 'deactivation',
    });
  });
});
