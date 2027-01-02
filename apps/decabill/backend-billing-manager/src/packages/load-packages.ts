import { type ContributorPackages, loadInstalledPackages } from '@forepath/shared/backend/util-contributor-packages';

import { HOST_MODULES } from './host-modules';
import { OLD_PACKAGE_LISTS, PACKAGES_APPLICATION } from './packages.constants';

/** Checks and loads the packages that the operator has installed. */
export async function loadPackages(): Promise<ContributorPackages> {
  return loadInstalledPackages({
    application: PACKAGES_APPLICATION,
    hostModules: HOST_MODULES,
    oldLists: OLD_PACKAGE_LISTS,
    allowedPrefixes: ['@decabill/'],
    appRoot: process.cwd(),
  });
}
