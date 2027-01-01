import type { ServerNotificationEvent } from '@forepath/shared/frontend/data-access-notification-center';
import { notificationParam } from '@forepath/shared/frontend/feature-notification-center';

import type {
  DecabillNotificationContext,
  DecabillNotificationPresenters,
} from '../../notifications/decabill-notification.types';
import { swarmTabLink } from '../container-manager/swarms/container-swarms.links';
import { contributorPageLink } from '../contributor-ui.registry';

import {
  APP_STORE_REPOSITORIES_PAGE_ID,
  APP_STORE_SWARM_TAB_ID,
  APP_STORE_TAB_ID,
} from './application-store.constants';

/** Live notifications of the Application Store: installations (customer) and repository syncs (staff). */
export function appStoreNotificationPresenters(context: DecabillNotificationContext): DecabillNotificationPresenters {
  const tab = (event: ServerNotificationEvent) => {
    const swarmId = notificationParam(event, 'swarmId');

    return swarmId
      ? swarmTabLink(swarmId, APP_STORE_SWARM_TAB_ID, context.isStaff())
      : context.serviceLink(event, APP_STORE_TAB_ID);
  };

  return {
    'app_installation.installed': {
      title: $localize`:@@decabillNotifications-appInstalledTitle:Application installed`,
      message: $localize`:@@decabillNotifications-appInstalledMessage:An application of the Application Store is installed and running.`,
      link: tab,
    },
    'app_installation.updated': {
      title: $localize`:@@decabillNotifications-appUpdatedTitle:Application updated`,
      message: $localize`:@@decabillNotifications-appUpdatedMessage:The change of an application was applied.`,
      link: tab,
    },
    'app_installation.uninstalled': {
      title: $localize`:@@decabillNotifications-appUninstalledTitle:Application removed`,
      message: (event) =>
        notificationParam(event, 'swarmId')
          ? $localize`:@@decabillNotifications-appUninstalledSwarmMessage:An application was removed from the swarm.`
          : $localize`:@@decabillNotifications-appUninstalledMessage:An application was removed from the service.`,
      link: tab,
    },
    'app_installation.failed': {
      title: $localize`:@@decabillNotifications-appFailedTitle:Application needs attention`,
      message: (event) =>
        notificationParam(event, 'swarmId')
          ? $localize`:@@decabillNotifications-appFailedSwarmMessage:A change of an application in the swarm failed, or it no longer runs as it should. The Applications tab of the swarm shows why.`
          : $localize`:@@decabillNotifications-appFailedMessage:A change of an application failed or it no longer runs. The Applications tab shows why.`,
      link: tab,
    },
    'app_installation.taken_down': {
      title: $localize`:@@decabillNotifications-appTakenDownTitle:Application version withdrawn`,
      message: $localize`:@@decabillNotifications-appTakenDownMessage:The publisher withdrew the installed version of an application. Update or remove it.`,
      link: tab,
    },
    'app_repository.synced': {
      title: $localize`:@@decabillNotifications-appRepositorySyncedTitle:Template repository fetched`,
      message: $localize`:@@decabillNotifications-appRepositorySyncedMessage:A template repository of the Application Store was fetched and verified again.`,
      link: () => ({ commands: contributorPageLink('admin', APP_STORE_REPOSITORIES_PAGE_ID) }),
    },
    'app_repository.sync_failed': {
      title: $localize`:@@decabillNotifications-appRepositoryFailedTitle:Template repository not fetched`,
      message: $localize`:@@decabillNotifications-appRepositoryFailedMessage:A template repository of the Application Store could not be fetched or verified.`,
      link: () => ({ commands: contributorPageLink('admin', APP_STORE_REPOSITORIES_PAGE_ID) }),
    },
  };
}

export function appStoreNotificationSources(): Record<string, string> {
  return { 'application-store': $localize`:@@decabillNotifications-sourceApplicationStore:Application Store` };
}
