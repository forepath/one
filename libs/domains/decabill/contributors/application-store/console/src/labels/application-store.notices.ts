import {
  contributorPageLink,
  type DecabillNotificationContext,
} from '@forepath/decabill/frontend/util-contributor-host';
import {
  type ContributorNotices,
  type NotificationLink,
  notificationParam,
  type ServerNotificationEvent,
} from '@forepath/shared/frontend/util-contributor-ui';

import {
  APP_STORE_REPOSITORIES_PAGE_ID,
  APP_STORE_SWARM_TAB_ID,
  APP_STORE_TAB_ID,
} from '../constants/application-store.constants';
import { swarmTabLink } from '../utils/app-store-links.utils';

/** Words of notices about installations (customers) and fetched repositories (staff). */
export function applicationStoreNotices(context: DecabillNotificationContext): ContributorNotices {
  const tab = (event: ServerNotificationEvent): NotificationLink | null => {
    const swarmId = notificationParam(event, 'swarmId');

    return swarmId
      ? swarmTabLink(swarmId, APP_STORE_SWARM_TAB_ID, context.isStaff())
      : context.serviceLink(event, APP_STORE_TAB_ID);
  };

  return {
    codes: {
      'app_installation.installed': {
        title: $localize`:@@application-store-notice-appInstalledTitle:Application installed`,
        message: $localize`:@@application-store-notice-appInstalledMessage:An application of the Application Store is installed and running.`,
        link: tab,
      },
      'app_installation.updated': {
        title: $localize`:@@application-store-notice-appUpdatedTitle:Application updated`,
        message: $localize`:@@application-store-notice-appUpdatedMessage:The change of an application was applied.`,
        link: tab,
      },
      'app_installation.uninstalled': {
        title: $localize`:@@application-store-notice-appUninstalledTitle:Application removed`,
        message: (event) =>
          notificationParam(event, 'swarmId')
            ? $localize`:@@application-store-notice-appUninstalledSwarmMessage:An application was removed from the swarm.`
            : $localize`:@@application-store-notice-appUninstalledMessage:An application was removed from the service.`,
        link: tab,
      },
      'app_installation.failed': {
        title: $localize`:@@application-store-notice-appFailedTitle:Application needs attention`,
        message: (event) =>
          notificationParam(event, 'swarmId')
            ? $localize`:@@application-store-notice-appFailedSwarmMessage:A change of an application in the swarm failed, or it no longer runs as it should. The Applications tab of the swarm shows why.`
            : $localize`:@@application-store-notice-appFailedMessage:A change of an application failed or it no longer runs. The Applications tab shows why.`,
        link: tab,
      },
      'app_installation.taken_down': {
        title: $localize`:@@application-store-notice-appTakenDownTitle:Application version withdrawn`,
        message: $localize`:@@application-store-notice-appTakenDownMessage:The publisher withdrew the installed version of an application. Update or remove it.`,
        link: tab,
      },
      'app_repository.synced': {
        title: $localize`:@@application-store-notice-appRepositorySyncedTitle:Template repository fetched`,
        message: $localize`:@@application-store-notice-appRepositorySyncedMessage:A template repository of the Application Store was fetched and verified again.`,
        link: () => ({ commands: contributorPageLink('admin', APP_STORE_REPOSITORIES_PAGE_ID) }),
      },
      'app_repository.sync_failed': {
        title: $localize`:@@application-store-notice-appRepositoryFailedTitle:Template repository not fetched`,
        message: $localize`:@@application-store-notice-appRepositoryFailedMessage:A template repository of the Application Store could not be fetched or verified.`,
        link: () => ({ commands: contributorPageLink('admin', APP_STORE_REPOSITORIES_PAGE_ID) }),
      },
    },
  };
}
