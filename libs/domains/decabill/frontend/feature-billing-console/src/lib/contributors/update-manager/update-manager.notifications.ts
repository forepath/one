import { notificationNumberParam, notificationParam } from '@forepath/shared/frontend/feature-notification-center';

import type {
  DecabillNotificationContext,
  DecabillNotificationPresenters,
} from '../../notifications/decabill-notification.types';

import { UPDATE_MANAGER_TAB_ID } from './update-manager.constants';

/** Live notifications of the Update Manager add-on (finished update tasks). */
export function updateManagerNotificationPresenters(
  context: DecabillNotificationContext,
): DecabillNotificationPresenters {
  const tab = (event: Parameters<DecabillNotificationContext['serviceLink']>[0]) =>
    context.serviceLink(event, UPDATE_MANAGER_TAB_ID);

  return {
    'system_update.completed': {
      title: $localize`:@@decabillNotifications-systemUpdateCompletedTitle:Updates installed`,
      // Tasks without a package manager (tooling, reboot, automatic updates) name none.
      message: (event) => {
        const manager = notificationParam(event, 'manager');
        const count = notificationNumberParam(event, 'packageCount');

        if (!manager) {
          return count > 0
            ? $localize`:@@decabillNotifications-systemUpdateCompletedPlainPackagesMessage:The update task finished for ${count}:count: packages.`
            : $localize`:@@decabillNotifications-systemUpdateCompletedPlainMessage:The update task finished.`;
        }

        return count > 0
          ? $localize`:@@decabillNotifications-systemUpdateCompletedPackagesMessage:The update task (${manager}:manager:) finished for ${count}:count: packages.`
          : $localize`:@@decabillNotifications-systemUpdateCompletedMessage:The update task (${manager}:manager:) finished.`;
      },
      link: tab,
    },
    'system_update.failed': {
      title: $localize`:@@decabillNotifications-systemUpdateFailedTitle:Update task failed`,
      message: (event) => {
        const manager = notificationParam(event, 'manager');

        return manager
          ? $localize`:@@decabillNotifications-systemUpdateFailedMessage:The update task (${manager}:manager:) failed.`
          : $localize`:@@decabillNotifications-systemUpdateFailedPlainMessage:The update task failed.`;
      },
      link: tab,
    },
  };
}

/** Module notices of the Update Manager add-on (`addon.notice`). */
export function updateManagerNoticePresenters(context: DecabillNotificationContext): DecabillNotificationPresenters {
  const tab = (event: Parameters<DecabillNotificationContext['serviceLink']>[0]) =>
    context.serviceLink(event, UPDATE_MANAGER_TAB_ID);

  return {
    'update_manager.security_updates_pending': {
      title: $localize`:@@decabillNotifications-securityUpdatesPendingTitle:Security updates available`,
      message: (event) =>
        $localize`:@@decabillNotifications-securityUpdatesPendingMessage:${notificationNumberParam(event, 'count')}:count: security updates are pending.`,
      link: tab,
    },
    'update_manager.reboot_required': {
      title: $localize`:@@decabillNotifications-rebootRequiredTitle:Reboot required`,
      message: $localize`:@@decabillNotifications-rebootRequiredMessage:The server needs a reboot to finish installing updates.`,
      link: tab,
    },
    // Recovery notices (the condition of an earlier notice is over).
    'update_manager.security_updates_pending.resolved': {
      title: $localize`:@@decabillNotifications-securityUpdatesResolvedTitle:Security updates installed`,
      message: $localize`:@@decabillNotifications-securityUpdatesResolvedMessage:No security updates are pending anymore.`,
      link: tab,
    },
    'update_manager.reboot_required.resolved': {
      title: $localize`:@@decabillNotifications-rebootResolvedTitle:Reboot completed`,
      message: $localize`:@@decabillNotifications-rebootResolvedMessage:The server no longer needs a reboot.`,
      link: tab,
    },
  };
}

export function updateManagerNotificationSources(): Record<string, string> {
  return { 'update-manager': $localize`:@@decabillNotifications-sourceUpdateManager:Update Manager` };
}
