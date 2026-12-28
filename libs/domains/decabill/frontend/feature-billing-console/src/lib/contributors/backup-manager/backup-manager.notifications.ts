import type { ServerNotificationEvent } from '@forepath/shared/frontend/data-access-notification-center';

import type {
  DecabillNotificationContext,
  DecabillNotificationPresenters,
} from '../../notifications/decabill-notification.types';

import { BACKUPS_TAB_ID } from './backup-manager.constants';

/** Live notifications of the Backups add-on. */
export function backupNotificationPresenters(context: DecabillNotificationContext): DecabillNotificationPresenters {
  const link = (event: ServerNotificationEvent) => context.serviceLink(event, BACKUPS_TAB_ID);

  return {
    'backup.completed': {
      title: $localize`:@@decabillNotifications-backupCompletedTitle:Backup completed`,
      message: $localize`:@@decabillNotifications-backupCompletedMessage:A backup of a service finished.`,
      link,
    },
    'backup.failed': {
      title: $localize`:@@decabillNotifications-backupFailedTitle:Backup failed`,
      message: $localize`:@@decabillNotifications-backupFailedMessage:A backup did not complete. The Backups tab of the service shows why.`,
      link,
    },
    'backup.overdue': {
      title: $localize`:@@decabillNotifications-backupOverdueTitle:Backup overdue`,
      message: $localize`:@@decabillNotifications-backupOverdueMessage:A backup plan has not completed a backup for longer than planned.`,
      link,
    },
    'backup_restore.completed': {
      title: $localize`:@@decabillNotifications-backupRestoredTitle:Restore completed`,
      message: $localize`:@@decabillNotifications-backupRestoredMessage:A backup was restored to a service.`,
      link,
    },
    'backup_restore.failed': {
      title: $localize`:@@decabillNotifications-backupRestoreFailedTitle:Restore failed`,
      message: $localize`:@@decabillNotifications-backupRestoreFailedMessage:A restore did not complete. The Backups tab of the service shows why.`,
      link,
    },
    'backup_target.missing': {
      title: $localize`:@@decabillNotifications-backupTargetMissingTitle:Backup target missing`,
      message: $localize`:@@decabillNotifications-backupTargetMissingMessage:Backups of a service wait for a target. Add one to start them.`,
      link,
    },
  };
}
