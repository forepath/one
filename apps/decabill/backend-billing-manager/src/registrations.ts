import { BillingSettingsOverridesRepository, checkDecabillRegistrations } from '@forepath/decabill/backend';
import { UserRole, UsersRoles } from '@forepath/identity/backend';
import { createPackagesArea } from '@forepath/packages';
import { type ContributorPackages, withProblems } from '@forepath/shared/backend/util-contributor-packages';
import type { RegistrationSet } from '@forepath/shared/backend/util-contributors';

import { AREAS } from './areas';
import { CONTRIBUTORS } from './contributors';
import { BillingPackagesAccess } from './packages/billing-packages.access';
import { BillingPackagesModule } from './packages/billing-packages.module';
import { PACKAGES_APPLICATION } from './packages/packages.constants';

/** Areas and contributors that are built in, and those that the operator has installed. */
export function createRegistrations(
  { packages, external }: ContributorPackages = { packages: [], external: [] },
): RegistrationSet {
  const { leftOut } = checkDecabillRegistrations([...AREAS, ...CONTRIBUTORS], external);
  const packagesArea = createPackagesArea({
    controllerPath: 'admin/billing/packages',
    decorators: [UsersRoles(UserRole.ADMIN)],
    application: PACKAGES_APPLICATION,
    packages: withProblems(packages, leftOut),
    access: BillingPackagesAccess,
    store: BillingSettingsOverridesRepository,
    imports: [BillingPackagesModule],
  });

  return checkDecabillRegistrations([...AREAS, ...CONTRIBUTORS, packagesArea], external);
}
