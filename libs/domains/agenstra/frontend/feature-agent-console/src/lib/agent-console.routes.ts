import { Route } from '@angular/router';
import type { AgenstraUi } from '@forepath/agenstra/frontend/util-contributor-host';
import {
  adminGuard,
  authGuard,
  identityAuthProviders,
  identityAuthRoutes,
  roleHomeGuard,
} from '@forepath/identity/frontend';
import { provideActionCenter, provideActionCenterPresenters } from '@forepath/shared/frontend/feature-action-center';
import { provideRouteNotificationPresenters } from '@forepath/shared/frontend/feature-notification-center';
import { createUpdatesAdminRoutes, updatesAdminProviders } from '@forepath/shared/frontend/feature-updates';
import { SETTINGS_LABELS, mergeSettingsLabels } from '@forepath/shared/frontend/util-contributor-ui';
import { provideEffects } from '@ngrx/effects';
import { provideMonacoEditor } from 'ngx-monaco-editor-v2';

import {
  AGENSTRA_PLATFORM_ACTION_LINKS,
  agenstraActionCenterPresenters,
} from './action-center/agenstra-action-center.presenters';
import { CONSOLE_MODE_HOME } from './container/container-nav-urls';
import { provideContributors } from './contributors/contributor-host.providers';
import { mergeNotificationPresenters } from './contributors/contributor-labels';
import { createContributorPageRoutes, findConfigurationPage } from './contributors/contributor-pages';
import { registerToolCallUis } from './contributors/tool-calls.registry';
import { agenstraNotificationPresenters } from './notifications/agenstra-notification.presenters';
import { createAgentTasksParts } from './parts/agent-tasks.parts';
import { createAgentsParts } from './parts/agents.parts';
import { createChatParts } from './parts/chat.parts';
import { createContextImportParts } from './parts/context-import.parts';
import { createDashboardParts } from './parts/dashboard.parts';
import { createDeploymentsParts } from './parts/deployments.parts';
import { createEnvironmentsParts } from './parts/environments.parts';
import { createFilesParts } from './parts/files.parts';
import { createGraphsParts } from './parts/graphs.parts';
import { createKnowledgeParts } from './parts/knowledge.parts';
import { createSearchParts } from './parts/search.parts';
import { createStatisticsParts } from './parts/statistics.parts';
import { createTicketsParts } from './parts/tickets.parts';
import { createVersionControlParts } from './parts/version-control.parts';
import { createVirtualDesktopParts } from './parts/virtual-desktop.parts';
import { createWorkspacesParts } from './parts/workspaces.parts';
import { CONTROLLER_SETTINGS_LABELS } from './settings/controller-settings-labels';
import type { ConsoleParts } from './types/console-parts.types';

/** The pages of the console. The application adds those of its areas, because libraries may not know areas. */
export function createAgentConsoleRoutes(areaRoutes: Route[], contributorUis: readonly AgenstraUi[] = []): Route[] {
  registerToolCallUis(contributorUis);

  // The pages of contributors come between those of the two lists.
  return createRoutes(
    areaRoutes,
    contributorUis,
    [createDashboardParts(), createStatisticsParts()],
    [
      createWorkspacesParts(),
      createAgentsParts(),
      createEnvironmentsParts(),
      createFilesParts(),
      createSearchParts(),
      createVersionControlParts(),
      createVirtualDesktopParts(),
      createTicketsParts(),
      createKnowledgeParts(),
      createChatParts(),
      createAgentTasksParts(),
      createDeploymentsParts(),
      createGraphsParts(),
      createContextImportParts(),
    ],
  );
}

/** The pages of one kind, in the order of the areas. */
const pagesOf = (parts: readonly ConsoleParts[], kind: 'pages' | 'connections' | 'lastPages'): Route[] =>
  parts.flatMap((part) => part[kind] ?? []);
const createRoutes = (
  areaRoutes: Route[],
  contributorUis: readonly AgenstraUi[],
  firstParts: readonly ConsoleParts[],
  parts: readonly ConsoleParts[],
): Route[] => [
  {
    path: '',
    loadComponent: () => import('./container/container.component').then((m) => m.AgentConsoleContainerComponent),
    children: [
      {
        // Home of the highest console mode: admin overview (admins, managers) or workspaces.
        path: '',
        pathMatch: 'full',
        canActivate: [roleHomeGuard(CONSOLE_MODE_HOME)],
        children: [],
      },
      // Identity auth routes (login, register, password reset, email confirmation, user management)
      ...identityAuthRoutes,
      ...createUpdatesAdminRoutes([authGuard, adminGuard]),
      ...areaRoutes,
      ...pagesOf(firstParts, 'pages'),
      ...createContributorPageRoutes(contributorUis),
      {
        path: 'connections',
        canActivate: [authGuard, adminGuard],
        loadComponent: () =>
          import('./connections/connections-shell/connections-shell.component').then(
            (m) => m.ConnectionsShellComponent,
          ),
        children: [{ path: '', pathMatch: 'full', redirectTo: 'deployments' }, ...pagesOf(parts, 'connections')],
      },
      ...pagesOf(parts, 'pages'),
      ...pagesOf(parts, 'lastPages'),
      {
        path: '**',
        redirectTo: '',
      },
    ],
    providers: [
      // Identity auth state (authentication reducer, facade, and auth effects)
      ...identityAuthProviders,
      ...updatesAdminProviders,
      ...provideActionCenter(AGENSTRA_PLATFORM_ACTION_LINKS),
      provideActionCenterPresenters(() => agenstraActionCenterPresenters(findConfigurationPage(contributorUis))),
      provideRouteNotificationPresenters(() =>
        mergeNotificationPresenters(agenstraNotificationPresenters(), contributorUis),
      ),
      { provide: SETTINGS_LABELS, useValue: mergeSettingsLabels(CONTROLLER_SETTINGS_LABELS, contributorUis) },
      ...provideContributors(contributorUis),
      ...[...firstParts, ...parts].flatMap(({ providers }) => providers),
      // Effects are only active when this feature route is loaded
      provideEffects(Object.assign({}, ...[...firstParts, ...parts].map(({ effects }) => effects))),
      provideMonacoEditor(),
    ],
  },
];
