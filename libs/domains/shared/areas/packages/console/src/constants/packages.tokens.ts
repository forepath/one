import { InjectionToken } from '@angular/core';

import type { PackagePageProblem } from '../types/package-page-problem.types';

export interface PackagesEnvironment {
  /** Base REST API URL (no trailing slash). */
  apiUrl: string;
  /** Path of the routes below it, such as `admin/packages`. */
  basePath: string;
}

export const PACKAGES_ENVIRONMENT = new InjectionToken<PackagesEnvironment>('PackagesEnvironment');

/** Why pages of a package are missing in this console, by the key of the contributor. */
export const PACKAGE_PAGE_PROBLEMS = new InjectionToken<ReadonlyMap<string, PackagePageProblem>>(
  'PackagePageProblems',
  {
    factory: () => new Map(),
  },
);
