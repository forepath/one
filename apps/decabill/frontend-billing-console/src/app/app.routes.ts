import { inject, LOCALE_ID } from '@angular/core';
import { Route } from '@angular/router';
import { createFilesRoutes } from '@decabill/files-console';
import { loadQuickSearch } from '@decabill/search-console';
import { createSigningKeysRoutes, createVerifyRoutes } from '@decabill/signing-console';
import { createTaxCurrencyRoutes } from '@decabill/tax-currency-console';
import { billingAdminGuard, createBillingConsoleRoutes } from '@forepath/decabill/frontend/feature-billing-console';
import {
  DECABILL_UI_API_VERSIONS,
  type DecabillNotificationContext,
} from '@forepath/decabill/frontend/util-contributor-host';
import { adminOnlyGuard, authGuard } from '@forepath/identity/frontend';
import { createPackagesRoutes } from '@forepath/packages-console';
import { createQueuesRoutes } from '@forepath/queues-console';
import { loadConsoleParts, type LoadedConsoleParts } from '@forepath/shared/frontend/util-contributor-loader';

import { AREA_UIS } from './area-uis';
import { CONTRIBUTOR_UIS } from './contributor-uis';

let installedParts: Promise<LoadedConsoleParts<DecabillNotificationContext>> | undefined;

/** All pages of the console: its own ones and those of the areas and contributors. */
export function createAppRoutes({ parts, problems }: LoadedConsoleParts<DecabillNotificationContext>): Route[] {
  return createBillingConsoleRoutes(
    [
      ...createPackagesRoutes([authGuard, adminOnlyGuard], { pageProblems: problems }),
      ...createQueuesRoutes([authGuard, adminOnlyGuard]),
      ...createFilesRoutes([authGuard, billingAdminGuard]),
      ...createTaxCurrencyRoutes([authGuard, billingAdminGuard]),
      ...createSigningKeysRoutes([authGuard, billingAdminGuard, adminOnlyGuard]),
      ...createVerifyRoutes(),
    ],
    [...AREA_UIS, ...CONTRIBUTOR_UIS, ...parts],
    loadQuickSearch,
  );
}

/** Also loads the pages of installed packages. The router waits for it, so the console starts with all of them. */
export async function loadAppRoutes(): Promise<Route[]> {
  const language = inject(LOCALE_ID);

  installedParts ??= loadConsoleParts<DecabillNotificationContext>({
    application: 'decabill',
    apiVersions: DECABILL_UI_API_VERSIONS,
    language,
    loadSharedModules: () => import('./shared-modules').then(({ SHARED_MODULES }) => SHARED_MODULES),
  });

  return createAppRoutes(await installedParts);
}
