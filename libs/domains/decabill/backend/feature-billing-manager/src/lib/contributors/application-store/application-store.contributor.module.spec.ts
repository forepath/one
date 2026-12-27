import { IS_PUBLIC_KEY } from '@forepath/identity/backend';

import { listNestModuleControllers, validateContributorNestModule } from '../../utils/contributor-nest.types';

import { APPLICATION_STORE_NEST_REGISTRATION } from './application-store.contributor.module';

describe('Application Store contributor module', () => {
  it('registers only controllers on the paths and scopes contributors may use', () => {
    expect(() => validateContributorNestModule(APPLICATION_STORE_NEST_REGISTRATION)).not.toThrow();
  });

  it('opens nothing but the public app list to anonymous callers', () => {
    const open = listNestModuleControllers(APPLICATION_STORE_NEST_REGISTRATION.nestModule).flatMap((controller) => {
      const prototype = controller.prototype as Record<string, object>;

      return [
        ...(Reflect.getMetadata(IS_PUBLIC_KEY, controller) ? [controller.name] : []),
        ...Object.getOwnPropertyNames(prototype)
          .filter((name) => name !== 'constructor' && Reflect.getMetadata(IS_PUBLIC_KEY, prototype[name]))
          .map((name) => `${controller.name}.${name}`),
      ];
    });

    expect(open).toEqual(['ApplicationStoreController.listPublicApps']);
  });
});
