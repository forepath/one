import {
  connectNotificationsSocket$,
  disconnectNotificationsSocket$,
  markEnvironmentRead$,
  markChatSessionRead$,
  NotificationsFacade,
  notificationsReducer,
  playUnreadNotificationSound$,
  playUnreadSoundEffect$,
  notifyUnreadMessages$,
  reassertActiveChatAfterSnapshot$,
  setActiveEnvironment$,
  AdminOverviewFacade,
  adminOverviewReducer,
  loadAdminOverview$,
} from '@forepath/agenstra/frontend/data-access-agent-console';
import { adminGuard, authGuard } from '@forepath/identity/frontend';
import { provideState } from '@ngrx/store';

import type { ConsoleParts } from '../types/console-parts.types';

/** What the area `dashboard` adds to the console. */
export function createDashboardParts(): ConsoleParts {
  return {
    pages: [
      {
        path: 'overview/:clientId',
        canActivate: [authGuard, adminGuard],
        loadComponent: () => import('../admin-overview/admin-overview.component').then((m) => m.AdminOverviewComponent),
        title: $localize`:@@featureAgentConsole-adminOverviewTitle:Overview :: Agenstra`,
      },
      {
        path: 'overview',
        canActivate: [authGuard, adminGuard],
        loadComponent: () => import('../admin-overview/admin-overview.component').then((m) => m.AdminOverviewComponent),
        title: $localize`:@@featureAgentConsole-adminOverviewTitle:Overview :: Agenstra`,
      },
    ],
    providers: [
      AdminOverviewFacade,
      NotificationsFacade,
      provideState('adminOverview', adminOverviewReducer),
      provideState('notifications', notificationsReducer),
    ],
    effects: {
      loadAdminOverview$,
      connectNotificationsSocket$,
      disconnectNotificationsSocket$,
      markEnvironmentRead$,
      markChatSessionRead$,
      setActiveEnvironment$,
      reassertActiveChatAfterSnapshot$,
      playUnreadNotificationSound$,
      playUnreadSoundEffect$,
      notifyUnreadMessages$,
    },
  };
}
