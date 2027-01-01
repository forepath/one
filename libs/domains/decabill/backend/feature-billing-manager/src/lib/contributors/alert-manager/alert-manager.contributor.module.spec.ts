import { IS_PUBLIC_KEY, REQUIRE_SCOPES_KEY } from '@forepath/identity/backend';

import { listNestModuleControllers, validateContributorNestModule } from '../../utils/contributor-nest.types';

import { ALERT_MANAGER_NEST_REGISTRATION } from './alert-manager.contributor.module';
import { createBuiltinAddonModules } from './builtin-addon-modules';
import { ALERT_SETTINGS, alertMaxChannels } from './constants/alert-manager.settings';

describe('Alerts contributor module', () => {
  const routes = listNestModuleControllers(ALERT_MANAGER_NEST_REGISTRATION.nestModule).flatMap((controller) => {
    const prototype = controller.prototype as Record<string, object>;

    return Object.getOwnPropertyNames(prototype)
      .filter((name) => name !== 'constructor')
      .map((name) => ({ name: `${controller.name}.${name}`, controller, handler: prototype[name] as object }));
  });

  it('registers only controllers on the paths and scopes contributors may use', () => {
    expect(() => validateContributorNestModule(ALERT_MANAGER_NEST_REGISTRATION)).not.toThrow();
  });

  it('guards every route: an alerts scope everywhere, the admin one on admin routes, nothing public', () => {
    expect(routes).toHaveLength(54);

    for (const { name, controller, handler } of routes) {
      expect(Reflect.getMetadata(IS_PUBLIC_KEY, handler) ?? Reflect.getMetadata(IS_PUBLIC_KEY, controller)).toBeFalsy();
      expect([name, Reflect.getMetadata(REQUIRE_SCOPES_KEY, handler)]).toEqual([
        name,
        [name.startsWith('Admin') ? 'alerts:admin' : expect.stringMatching(/^alerts:(read|write)$/)],
      ]);
    }
  });

  it('is an integrated add-on with a tab, two pages per area and three jobs', () => {
    const [module] = createBuiltinAddonModules({ lifecycle: {} as never, evaluator: {} as never });

    expect(module?.displayName).toBe('Alerts');
    expect(module?.requiredModules).toBeUndefined();
    expect(module?.serviceTabs?.map((tab) => tab.id)).toEqual(['alert-manager']);
    expect(module?.navigationEntries?.map((entry) => `${entry.area}:${entry.id}`)).toEqual([
      'customer:alert-channels',
      'customer:alert-presets',
      'admin:alert-channels',
      'admin:alert-presets',
    ]);
    expect(module?.jobs?.map((job) => job.key)).toEqual([
      'alert-evaluation',
      'alert-host-samples',
      'alert-maintenance',
    ]);
  });

  it('reads settings within their limits', () => {
    expect(ALERT_SETTINGS).toHaveLength(8);

    for (const [value, expected] of [
      ['', 20],
      ['abc', 20],
      ['0', 1],
      ['9999', 200],
      ['5', 5],
    ] as const) {
      process.env['BILLING_ALERTS_MAX_CHANNELS'] = value;
      expect(alertMaxChannels()).toBe(expected);
    }

    delete process.env['BILLING_ALERTS_MAX_CHANNELS'];
  });
});
