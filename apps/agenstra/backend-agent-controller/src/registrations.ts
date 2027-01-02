import {
  checkControllerRegistrations,
  ControllerSettingsOverridesRepository,
} from '@forepath/agenstra/backend/feature-agent-controller';
import { UserRole, UsersRoles } from '@forepath/identity/backend';
import { createPackagesArea } from '@forepath/packages';
import { type ContributorPackages, withProblems } from '@forepath/shared/backend/util-contributor-packages';
import type { RegistrationSet } from '@forepath/shared/backend/util-contributors';

import { CONTRIBUTORS } from './contributors';
import { ControllerPackagesAccess } from './packages/controller-packages.access';
import { ControllerPackagesModule } from './packages/controller-packages.module';
import { PACKAGES_APPLICATION } from './packages/packages.constants';

/** Areas and contributors that are built in, and those that the operator has installed. */
export function createRegistrations(
  { packages, external }: ContributorPackages = { packages: [], external: [] },
): RegistrationSet {
  const { leftOut } = checkControllerRegistrations(CONTRIBUTORS, external);
  const packagesArea = createPackagesArea({
    controllerPath: 'admin/packages',
    decorators: [UsersRoles(UserRole.ADMIN)],
    application: PACKAGES_APPLICATION,
    packages: withProblems(packages, leftOut),
    access: ControllerPackagesAccess,
    store: ControllerSettingsOverridesRepository,
    imports: [ControllerPackagesModule],
  });

  return checkControllerRegistrations([...CONTRIBUTORS, packagesArea], external);
}
