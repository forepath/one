import type { SettingLabel } from '@forepath/shared/frontend/util-contributor-ui';

/** Localized labels of the Backups settings (declared by the backend add-on module). */
export const BACKUP_SETTING_LABELS: Record<string, SettingLabel> = {
  BILLING_BACKUPS_INTERVAL: {
    title: $localize`:@@backup-manager-setting-title-BILLING_BACKUPS_INTERVAL:Backup worker interval (ms)`,
    description: $localize`:@@backup-manager-setting-description-BILLING_BACKUPS_INTERVAL:How often due backups are started and running ones are checked.`,
  },
  BILLING_BACKUPS_CONCURRENCY: {
    title: $localize`:@@backup-manager-setting-title-BILLING_BACKUPS_CONCURRENCY:Backup worker concurrency`,
    description: $localize`:@@backup-manager-setting-description-BILLING_BACKUPS_CONCURRENCY:Servers contacted in parallel.`,
  },
  BILLING_BACKUPS_TIMEZONE: {
    title: $localize`:@@backup-manager-setting-title-BILLING_BACKUPS_TIMEZONE:Time zone of automatic plans`,
    description: $localize`:@@backup-manager-setting-description-BILLING_BACKUPS_TIMEZONE:IANA time zone of the nightly plan every service starts with.`,
  },
  BILLING_BACKUPS_MAX_HOURS: {
    title: $localize`:@@backup-manager-setting-title-BILLING_BACKUPS_MAX_HOURS:Longest run (hours)`,
    description: $localize`:@@backup-manager-setting-description-BILLING_BACKUPS_MAX_HOURS:Backups and restores that take longer are stopped.`,
  },
  BILLING_BACKUPS_HISTORY_DAYS: {
    title: $localize`:@@backup-manager-setting-title-BILLING_BACKUPS_HISTORY_DAYS:Failed runs: retention (days)`,
    description: $localize`:@@backup-manager-setting-description-BILLING_BACKUPS_HISTORY_DAYS:Failed and canceled runs older than this leave the history.`,
  },
  BILLING_BACKUPS_SAFETY_DAYS: {
    title: $localize`:@@backup-manager-setting-title-BILLING_BACKUPS_SAFETY_DAYS:Safety backups: retention (days)`,
    description: $localize`:@@backup-manager-setting-description-BILLING_BACKUPS_SAFETY_DAYS:How long the backup made before a restore stays on the target.`,
  },
};
