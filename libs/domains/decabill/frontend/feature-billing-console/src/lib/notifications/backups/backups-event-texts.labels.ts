import type { WebhookEventTexts } from '@forepath/notification-delivery-api';

/** A function, so that the translations are loaded before `$localize` runs. */
export function backupsEventTexts(): WebhookEventTexts {
  return {
    'backup.completed': {
      label: $localize`:@@webhookEvent-backup-completed-label:Backup completed`,
      description: $localize`:@@webhookEvent-backup-completed-description:Sent when a backup of a service was completed.`,
    },
    'backup.failed': {
      label: $localize`:@@webhookEvent-backup-failed-label:Backup failed`,
      description: $localize`:@@webhookEvent-backup-failed-description:Sent when a backup of a service failed.`,
    },
    'backup.overdue': {
      label: $localize`:@@webhookEvent-backup-overdue-label:Backup overdue`,
      description: $localize`:@@webhookEvent-backup-overdue-description:Sent when a backup plan has had no usable backup for longer than its schedule allows.`,
    },
    'backup_restore.completed': {
      label: $localize`:@@webhookEvent-backup_restore-completed-label:Restore completed`,
      description: $localize`:@@webhookEvent-backup_restore-completed-description:Sent when a backup was restored to a service.`,
    },
    'backup_restore.failed': {
      label: $localize`:@@webhookEvent-backup_restore-failed-label:Restore failed`,
      description: $localize`:@@webhookEvent-backup_restore-failed-description:Sent when restoring a backup to a service failed.`,
    },
    'backup_target.missing': {
      label: $localize`:@@webhookEvent-backup_target-missing-label:Backup target missing`,
      description: $localize`:@@webhookEvent-backup_target-missing-description:Sent when a service has backups enabled but its customer has no backup target.`,
    },
  };
}
