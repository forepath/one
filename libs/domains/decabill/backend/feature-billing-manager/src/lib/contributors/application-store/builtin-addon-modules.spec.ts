import { BUILTIN_PROVISIONING_COMPATIBLE_OS_IMAGES } from '@forepath/decabill/backend/util-contributor-host';

import { createBuiltinAddonModules } from './builtin-addon-modules';

describe('Application Store add-on module', () => {
  it('is an integrated add-on that requires the Container Manager and Network Manager and integrates DNS', () => {
    const [module] = createBuiltinAddonModules({
      lifecycle: {
        canDeactivate: jest.fn(),
        collectTenant: jest.fn(),
        summary: jest.fn(),
        provision: jest.fn(),
        teardown: jest.fn(),
      } as never,
      sync: { syncDue: jest.fn() } as never,
      runner: { reconcileTenant: jest.fn() } as never,
    });

    expect(module?.key).toBe('application-store');
    expect(module?.integratedCatalogAddon).toEqual(
      expect.objectContaining({
        key: 'application-store',
        compatibleOsImages: BUILTIN_PROVISIONING_COMPATIBLE_OS_IMAGES,
      }),
    );
    expect(module?.requiredModules).toEqual([{ moduleKey: 'container-manager' }, { moduleKey: 'network-manager' }]);
    expect(module?.optionalModules).toEqual([{ moduleKey: 'dns-manager' }]);
    expect(module?.serviceTabs?.map((tab) => tab.id)).toEqual(['application-store']);
    expect(module?.navigationEntries?.map((entry) => `${entry.area}:${entry.id}`)).toEqual([
      'customer:application-store',
      'customer:applications',
      'admin:application-store',
      'admin:applications',
      'admin:template-repositories',
    ]);
    expect(module?.jobs?.map((job) => job.key)).toEqual([
      'sync-application-store',
      'reconcile-application-store',
      'collect-application-store',
    ]);
    expect(module?.guards?.canDeactivate).toBeDefined();
    expect(module?.settings?.map((setting) => setting.key)).toContain('BILLING_APP_STORE_REPOSITORY_URL');
  });
});
