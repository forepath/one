import { PATH_METADATA } from '@nestjs/common/constants';

import { AdminUpdateManagerController } from './admin-update-manager.controller';
import { UpdateManagerController } from './update-manager.controller';

function routePaths(controller: new (...args: never[]) => unknown): string[] {
  const prototype = controller.prototype as Record<string, unknown>;

  return Object.getOwnPropertyNames(prototype)
    .map((name) => Reflect.getMetadata(PATH_METADATA, prototype[name] as object) as string | undefined)
    .filter((path): path is string => typeof path === 'string');
}

describe('Update Manager controllers', () => {
  it.each([UpdateManagerController, AdminUpdateManagerController])(
    '%p installs the tooling but never removes it while the add-on is active',
    (controller) => {
      const paths = routePaths(controller as never);

      expect(paths).toContain('tooling/install');
      expect(paths).not.toContain('tooling/uninstall');
      expect(paths).toContain('reboot');
    },
  );
});
