import { providerEventTexts } from '@agenstra/notifications-console';
import { inject, LOCALE_ID } from '@angular/core';
import { Route } from '@angular/router';
import {
  AGENSTRA_EVENT_TEXTS,
  createAgentConsoleRoutes,
  listWebhookWorkspaces,
} from '@forepath/agenstra/frontend/feature-agent-console';
import { ENVIRONMENT, type Environment } from '@forepath/agenstra/frontend/util-configuration';
import { AGENSTRA_UI_API_VERSIONS } from '@forepath/agenstra/frontend/util-contributor-host';
import { adminGuard, adminOnlyGuard, authGuard } from '@forepath/identity/frontend';
import { createWebhooksRoutes } from '@forepath/notification-delivery-console';
import { createPackagesRoutes } from '@forepath/packages-console';
import { createQueuesRoutes } from '@forepath/queues-console';
import { createSettingsRoutes } from '@forepath/settings-console';
import { loadConsoleParts, type LoadedConsoleParts } from '@forepath/shared/frontend/util-contributor-loader';

import { AREA_UIS } from './area-uis';
import { CONTRIBUTOR_UIS } from './contributor-uis';

let installedParts: Promise<LoadedConsoleParts> | undefined;

/** All pages of the console: its own ones and those of the areas and contributors. */
export function createAppRoutes({ parts, problems }: LoadedConsoleParts): Route[] {
  return createAgentConsoleRoutes(
    [
      ...createWebhooksRoutes([authGuard, adminGuard], {
        environment: () => ({
          apiUrl: inject<Environment>(ENVIRONMENT).console.urls.restApi,
          basePath: 'admin/webhooks',
        }),
        eventTexts: [...AGENSTRA_EVENT_TEXTS, providerEventTexts],
        workspaces: listWebhookWorkspaces,
      }),
      ...createPackagesRoutes([authGuard, adminOnlyGuard], { pageProblems: problems }),
      ...createQueuesRoutes([authGuard, adminOnlyGuard]),
      ...createSettingsRoutes([authGuard, adminOnlyGuard], 'system-settings'),
    ],
    [...AREA_UIS, ...CONTRIBUTOR_UIS, ...parts],
  );
}

/** Also loads the pages of installed packages. The router waits for it, so the console starts with all of them. */
export async function loadAppRoutes(): Promise<Route[]> {
  const language = inject(LOCALE_ID);

  installedParts ??= loadConsoleParts({
    application: 'agenstra',
    apiVersions: AGENSTRA_UI_API_VERSIONS,
    language,
    loadSharedModules: () => import('./shared-modules').then(({ SHARED_MODULES }) => SHARED_MODULES),
  });

  return createAppRoutes(await installedParts);
}
