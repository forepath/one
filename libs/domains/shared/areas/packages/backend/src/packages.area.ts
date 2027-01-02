import { type ContributorPackage, PackageConfirmations } from '@forepath/shared/backend/util-contributor-packages';
import { defineArea, type Registration } from '@forepath/shared/backend/util-contributors';
import type { SettingsOverridesStore } from '@forepath/shared/backend/util-settings-overrides';
import { Controller } from '@nestjs/common';

import { LOADED_PACKAGES, PACKAGE_CONFIRMATIONS, PACKAGES_ACCESS } from './constants/packages.tokens';
import { ConsolePartsController } from './controllers/console-parts.controller';
import { PackagesController } from './controllers/packages.controller';
import { PackagesGuard } from './guards/packages.guard';
import { ConsolePartsService } from './services/console-parts.service';
import { PackagesService } from './services/packages.service';
import type { PackagesAreaOptions } from './types/packages-area.types';

/** What the operator has installed next to the application, and the confirmation of packages without a trusted signature. */
export function createPackagesArea(options: PackagesAreaOptions): Registration {
  const { application, packages, access, store, imports } = options;

  for (const decorate of [Controller(options.controllerPath), ...options.decorators]) decorate(PackagesController);

  return defineArea({
    key: 'packages',
    imports,
    controllers: [PackagesController, ConsolePartsController],
    providers: [
      ConsolePartsService,
      PackagesGuard,
      PackagesService,
      { provide: PACKAGES_ACCESS, useClass: access },
      { provide: LOADED_PACKAGES, useValue: packages satisfies readonly ContributorPackage[] },
      {
        provide: PACKAGE_CONFIRMATIONS,
        inject: [store],
        useFactory: (overrides: SettingsOverridesStore) => new PackageConfirmations(overrides, application),
      },
    ],
  });
}
