import type { DecabillNotificationContext } from '@forepath/decabill/frontend/util-contributor-host';
import type { ContributorNotices, NotificationPresenter } from '@forepath/shared/frontend/util-contributor-ui';

import { BACKUPS_TAB_ID } from '../constants/backup-manager.constants';

/** Words of backups and restores. They open the Backups tab of the service. */
export function backupNotices(context: DecabillNotificationContext): ContributorNotices {
  const link: NotificationPresenter['link'] = (event) => context.serviceLink(event, BACKUPS_TAB_ID);

  return {
    events: {
      'backup.completed': {
        title: $localize`:@@backup-manager-notice-CompletedTitle:Backup completed`,
        message: $localize`:@@backup-manager-notice-CompletedMessage:A backup of a service finished.`,
        link,
      },
      'backup.failed': {
        title: $localize`:@@backup-manager-notice-FailedTitle:Backup failed`,
        message: $localize`:@@backup-manager-notice-FailedMessage:A backup did not complete. The Backups tab of the service shows why.`,
        link,
      },
      'backup.overdue': {
        title: $localize`:@@backup-manager-notice-OverdueTitle:Backup overdue`,
        message: $localize`:@@backup-manager-notice-OverdueMessage:A backup plan has not completed a backup for longer than planned.`,
        link,
      },
      'backup_restore.completed': {
        title: $localize`:@@backup-manager-notice-RestoredTitle:Restore completed`,
        message: $localize`:@@backup-manager-notice-RestoredMessage:A backup was restored to a service.`,
        link,
      },
      'backup_restore.failed': {
        title: $localize`:@@backup-manager-notice-RestoreFailedTitle:Restore failed`,
        message: $localize`:@@backup-manager-notice-RestoreFailedMessage:A restore did not complete. The Backups tab of the service shows why.`,
        link,
      },
      'backup_target.missing': {
        title: $localize`:@@backup-manager-notice-TargetMissingTitle:Backup target missing`,
        message: $localize`:@@backup-manager-notice-TargetMissingMessage:Backups of a service wait for a target. Add one to start them.`,
        link,
      },
    },
  };
}
