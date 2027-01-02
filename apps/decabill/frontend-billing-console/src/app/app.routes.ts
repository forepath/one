import { inject, LOCALE_ID } from '@angular/core';
import { Route } from '@angular/router';
import { createDocumentsRoutes, provideDocuments } from '@decabill/documents-console';
import { createFilesRoutes } from '@decabill/files-console';
import { provideNotificationFields } from '@decabill/notifications-console';
import { createOutputRoutes } from '@decabill/output-console';
import { loadConsoleFrame } from '@decabill/platform-console';
import { createProfilesRoutes, profilesEventTexts, provideProfiles } from '@decabill/profiles-console';
import { loadQuickSearch } from '@decabill/search-console';
import { createSigningKeysRoutes, createVerifyRoutes } from '@decabill/signing-console';
import { createTaxCurrencyRoutes } from '@decabill/tax-currency-console';
import {
  billingAdminGuard,
  createBillingConsoleRoutes,
  DECABILL_EVENT_TEXTS,
} from '@forepath/decabill/frontend/feature-billing-console';
import { ENVIRONMENT, type Environment } from '@forepath/decabill/frontend/util-configuration';
import {
  DECABILL_UI_API_VERSIONS,
  type DecabillNotificationContext,
} from '@forepath/decabill/frontend/util-contributor-host';
import { adminGuard, adminOnlyGuard, authGuard } from '@forepath/identity/frontend';
import { createWebhooksRoutes } from '@forepath/notification-delivery-console';
import { createPackagesRoutes } from '@forepath/packages-console';
import { createQueuesRoutes } from '@forepath/queues-console';
import { createSettingsRoutes } from '@forepath/settings-console';
import { loadConsoleParts, type LoadedConsoleParts } from '@forepath/shared/frontend/util-contributor-loader';

import { AREA_UIS } from './area-uis';
import { CONTRIBUTOR_UIS } from './contributor-uis';

let installedParts: Promise<LoadedConsoleParts<DecabillNotificationContext>> | undefined;

/** All pages of the console: its own ones and those of the areas and contributors. */
export function createAppRoutes({ parts, problems }: LoadedConsoleParts<DecabillNotificationContext>): Route[] {
  return createBillingConsoleRoutes(
    [
      ...createWebhooksRoutes([authGuard, adminGuard], {
        environment: () => ({
          apiUrl: inject<Environment>(ENVIRONMENT).billing.urls.restApi,
          basePath: 'admin/billing/webhooks',
        }),
        eventTexts: [...DECABILL_EVENT_TEXTS, profilesEventTexts],
      }),
      ...createPackagesRoutes([authGuard, adminOnlyGuard], { pageProblems: problems }),
      ...createQueuesRoutes([authGuard, adminOnlyGuard]),
      ...createSettingsRoutes([authGuard, adminOnlyGuard], 'administration/settings'),
      ...createFilesRoutes([authGuard, billingAdminGuard]),
      ...createOutputRoutes([authGuard, billingAdminGuard]),
      ...createTaxCurrencyRoutes([authGuard, billingAdminGuard]),
      ...createSigningKeysRoutes([authGuard, billingAdminGuard, adminOnlyGuard]),
      ...createVerifyRoutes(),
      ...createDocumentsRoutes({ customer: [authGuard], staff: [authGuard, billingAdminGuard] }),
      ...createProfilesRoutes({
        staff: [authGuard, billingAdminGuard],
        fullAdmins: [authGuard, adminOnlyGuard],
      }),
    ],
    [...AREA_UIS, ...CONTRIBUTOR_UIS, ...parts],
    loadConsoleFrame,
    loadQuickSearch,
    [provideDocuments(), provideNotificationFields(), provideProfiles()],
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
