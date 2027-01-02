import { BUILTIN_PROVISIONING_COMPATIBLE_OS_IMAGES } from '@forepath/decabill/backend/util-contributor-host';

import { BackupManagerAddon } from './backup-manager.addon';

describe('BackupManagerAddon', () => {
  const lifecycle = {
    provision: jest.fn(),
    teardown: jest.fn(),
    canDeactivate: jest.fn().mockResolvedValue({ allowed: true }),
  };
  const addon = new BackupManagerAddon(lifecycle as never);
  const ctx = { subscriptionId: 'sub-1', subscriptionItemId: 'item-1', addonId: 'addon-1' } as never;

  it('is an integrated add-on for all images that Decabill sets up', () => {
    expect(addon).toMatchObject({ key: 'backup-manager', displayName: 'Backups' });
    expect(addon.integratedCatalogAddon).toMatchObject({ key: 'backup-manager', name: 'Backups' });
    expect(addon.integratedCatalogAddon?.compatibleOsImages).toBe(BUILTIN_PROVISIONING_COMPATIBLE_OS_IMAGES);
    expect(addon.configFields?.map((field) => [field.key, field.defaultValue, field.showInOrderForm])).toEqual([
      ['BACKUPS_UNINSTALL_ON_DEACTIVATION', 'false', false],
    ]);
  });

  it('leaves start and end to the service', async () => {
    await addon.provision(ctx);
    await addon.teardown(ctx);
    await expect(addon.guards?.canDeactivate?.(ctx)).resolves.toEqual({ allowed: true });

    expect(lifecycle.provision).toHaveBeenCalledWith(ctx);
    expect(lifecycle.teardown).toHaveBeenCalledWith(ctx);
  });
});
