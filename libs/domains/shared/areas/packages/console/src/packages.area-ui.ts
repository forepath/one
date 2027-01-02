import type { CanActivateFn, Route } from '@angular/router';
import { buildPageTitle } from '@forepath/shared/frontend/util-configuration';
import { provideEffects } from '@ngrx/effects';
import { provideState } from '@ngrx/store';

import { PACKAGE_PAGE_PROBLEMS } from './constants/packages.tokens';
import { PackagesService } from './services/packages.service';
import { packagesEffects } from './state/packages/packages.effects';
import { PackagesFacade } from './state/packages/packages.facade';
import { PACKAGES_STATE, packagesReducer } from './state/packages/packages.reducer';
import type { PackagePageProblem } from './types/package-page-problem.types';

export interface PackagesRoutesOptions {
  path?: string;
  /** Packages whose pages could not be loaded, by the key of the contributor. */
  pageProblems?: ReadonlyMap<string, PackagePageProblem>;
}

/** The Packages page for administrators. The application provides `PACKAGES_ENVIRONMENT` and the guards. */
export function createPackagesRoutes(canActivate: CanActivateFn[], options: PackagesRoutesOptions = {}): Route[] {
  const { path = 'packages', pageProblems = new Map<string, PackagePageProblem>() } = options;

  return [
    {
      path,
      canActivate,
      title: () => buildPageTitle($localize`:@@packages-title:Packages`),
      providers: [
        PackagesService,
        PackagesFacade,
        { provide: PACKAGE_PAGE_PROBLEMS, useValue: pageProblems },
        provideState(PACKAGES_STATE, packagesReducer),
        provideEffects(packagesEffects),
      ],
      loadComponent: () => import('./pages/packages-page/packages-page.component').then((m) => m.PackagesPageComponent),
    },
  ];
}
