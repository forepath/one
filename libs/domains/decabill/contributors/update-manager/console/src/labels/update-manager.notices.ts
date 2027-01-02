import type { DecabillNotificationContext } from '@forepath/decabill/frontend/util-contributor-host';
import {
  type ContributorNotices,
  notificationNumberParam,
  notificationParam,
  type NotificationPresenter,
} from '@forepath/shared/frontend/util-contributor-ui';

import { UPDATE_MANAGER_TAB_ID } from '../constants/update-manager.constants';

/** Words of finished update tasks and the state of the packages. */
export function updateManagerNotices(context: DecabillNotificationContext): ContributorNotices {
  const tab: NotificationPresenter['link'] = (event) => context.serviceLink(event, UPDATE_MANAGER_TAB_ID);

  return {
    events: {
      'system_update.completed': {
        title: $localize`:@@update-manager-notice-systemUpdateCompletedTitle:Updates installed`,
        // Tasks without a package manager (tooling, reboot, automatic updates) name none.
        message: (event) => {
          const manager = notificationParam(event, 'manager');
          const count = notificationNumberParam(event, 'packageCount');

          if (!manager) {
            return count > 0
              ? $localize`:@@update-manager-notice-systemUpdateCompletedPlainPackagesMessage:The update task finished for ${count}:count: packages.`
              : $localize`:@@update-manager-notice-systemUpdateCompletedPlainMessage:The update task finished.`;
          }

          return count > 0
            ? $localize`:@@update-manager-notice-systemUpdateCompletedPackagesMessage:The update task (${manager}:manager:) finished for ${count}:count: packages.`
            : $localize`:@@update-manager-notice-systemUpdateCompletedMessage:The update task (${manager}:manager:) finished.`;
        },
        link: tab,
      },
      'system_update.failed': {
        title: $localize`:@@update-manager-notice-systemUpdateFailedTitle:Update task failed`,
        message: (event) => {
          const manager = notificationParam(event, 'manager');

          return manager
            ? $localize`:@@update-manager-notice-systemUpdateFailedMessage:The update task (${manager}:manager:) failed.`
            : $localize`:@@update-manager-notice-systemUpdateFailedPlainMessage:The update task failed.`;
        },
        link: tab,
      },
    },
    codes: {
      'update_manager.security_updates_pending': {
        title: $localize`:@@update-manager-notice-securityUpdatesPendingTitle:Security updates available`,
        message: (event) =>
          $localize`:@@update-manager-notice-securityUpdatesPendingMessage:${notificationNumberParam(event, 'count')}:count: security updates are pending.`,
        link: tab,
      },
      'update_manager.reboot_required': {
        title: $localize`:@@update-manager-notice-rebootRequiredTitle:Reboot required`,
        message: $localize`:@@update-manager-notice-rebootRequiredMessage:The server needs a reboot to finish installing updates.`,
        link: tab,
      },
      // Recovery notices (the condition of an earlier notice is over).
      'update_manager.security_updates_pending.resolved': {
        title: $localize`:@@update-manager-notice-securityUpdatesResolvedTitle:Security updates installed`,
        message: $localize`:@@update-manager-notice-securityUpdatesResolvedMessage:No security updates are pending anymore.`,
        link: tab,
      },
      'update_manager.reboot_required.resolved': {
        title: $localize`:@@update-manager-notice-rebootResolvedTitle:Reboot completed`,
        message: $localize`:@@update-manager-notice-rebootResolvedMessage:The server no longer needs a reboot.`,
        link: tab,
      },
    },
  };
}
