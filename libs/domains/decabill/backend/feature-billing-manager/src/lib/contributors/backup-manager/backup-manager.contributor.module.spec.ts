import { BUILTIN_PROVISIONING_COMPATIBLE_OS_IMAGES } from '@forepath/decabill/backend/util-contributor-host';
import { IS_PUBLIC_KEY, REQUIRE_SCOPES_KEY } from '@forepath/identity/backend';

import { listNestModuleControllers, validateContributorNestModule } from '../../utils/contributor-nest.types';

import { BACKUP_MANAGER_NEST_REGISTRATION } from './backup-manager.contributor.module';
import { createBuiltinAddonModules } from './builtin-addon-modules';

describe('Backups contributor module', () => {
  const routes = listNestModuleControllers(BACKUP_MANAGER_NEST_REGISTRATION.nestModule).flatMap((controller) => {
    const prototype = controller.prototype as Record<string, object>;

    return Object.getOwnPropertyNames(prototype)
      .filter((name) => name !== 'constructor')
      .map((name) => ({ name: `${controller.name}.${name}`, controller, handler: prototype[name] }));
  });

  it('registers only controllers on the paths and scopes contributors may use', () => {
    expect(() => validateContributorNestModule(BACKUP_MANAGER_NEST_REGISTRATION)).not.toThrow();
  });

  it('guards every route: a backups scope everywhere, the admin one on admin routes, nothing public', () => {
    expect(routes.length).toBeGreaterThan(40);

    for (const { name, controller, handler } of routes) {
      const scopes = Reflect.getMetadata(REQUIRE_SCOPES_KEY, handler) as string[];

      expect(Reflect.getMetadata(IS_PUBLIC_KEY, handler) ?? Reflect.getMetadata(IS_PUBLIC_KEY, controller)).toBeFalsy();
      expect([name, scopes]).toEqual([
        name,
        [name.startsWith('Admin') ? 'backups:admin' : expect.stringMatching(/^backups:(read|write)$/)],
      ]);
    }
  });

  it('offers the recovery kit to customers only', () => {
    expect(routes.filter((route) => route.name.endsWith('.recoveryKit')).map((route) => route.name)).toEqual([
      'BackupServiceController.recoveryKit',
    ]);
  });

  it('is an integrated add-on that works without Containers and Application Store', () => {
    const [module] = createBuiltinAddonModules({ lifecycle: {} as never });

    expect(module.displayName).toBe('Backups');
    expect(module.integratedCatalogAddon?.compatibleOsImages).toBe(BUILTIN_PROVISIONING_COMPATIBLE_OS_IMAGES);
    expect(module.requiredModules).toBeUndefined();
    expect(module.optionalModules).toEqual([{ moduleKey: 'container-manager' }, { moduleKey: 'application-store' }]);
    expect(module.navigationEntries?.map((entry) => `${entry.area}:${entry.id}`)).toEqual([
      'customer:backups',
      'customer:backup-targets',
      'admin:backups',
      'admin:backup-targets',
    ]);
    expect(module.jobs?.map((job) => job.key)).toEqual(['backup-runner']);
  });
});
