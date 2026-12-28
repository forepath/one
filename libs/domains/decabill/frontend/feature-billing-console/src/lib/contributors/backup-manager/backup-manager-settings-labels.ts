import type { SettingLabel } from '@forepath/shared/frontend/feature-settings';

/** Localized labels of the Backups settings (declared by the backend add-on module). */
export const BACKUP_SETTING_LABELS: Record<string, SettingLabel> = {
  BILLING_BACKUPS_INTERVAL: {
    title: $localize`:@@featureBillingSettings-title-BILLING_BACKUPS_INTERVAL:Backup worker interval (ms)`,
    description: $localize`:@@featureBillingSettings-description-BILLING_BACKUPS_INTERVAL:How often due backups are started and running ones are checked.`,
  },
  BILLING_BACKUPS_CONCURRENCY: {
    title: $localize`:@@featureBillingSettings-title-BILLING_BACKUPS_CONCURRENCY:Backup worker concurrency`,
    description: $localize`:@@featureBillingSettings-description-BILLING_BACKUPS_CONCURRENCY:Servers contacted in parallel.`,
  },
  BILLING_BACKUPS_TIMEZONE: {
    title: $localize`:@@featureBillingSettings-title-BILLING_BACKUPS_TIMEZONE:Time zone of automatic plans`,
    description: $localize`:@@featureBillingSettings-description-BILLING_BACKUPS_TIMEZONE:IANA time zone of the nightly plan every service starts with.`,
  },
  BILLING_BACKUPS_MAX_HOURS: {
    title: $localize`:@@featureBillingSettings-title-BILLING_BACKUPS_MAX_HOURS:Longest run (hours)`,
    description: $localize`:@@featureBillingSettings-description-BILLING_BACKUPS_MAX_HOURS:Backups and restores that take longer are stopped.`,
  },
  BILLING_BACKUPS_HISTORY_DAYS: {
    title: $localize`:@@featureBillingSettings-title-BILLING_BACKUPS_HISTORY_DAYS:Failed runs: retention (days)`,
    description: $localize`:@@featureBillingSettings-description-BILLING_BACKUPS_HISTORY_DAYS:Failed and canceled runs older than this leave the history.`,
  },
  BILLING_BACKUPS_SAFETY_DAYS: {
    title: $localize`:@@featureBillingSettings-title-BILLING_BACKUPS_SAFETY_DAYS:Safety backups: retention (days)`,
    description: $localize`:@@featureBillingSettings-description-BILLING_BACKUPS_SAFETY_DAYS:How long the backup made before a restore stays on the target.`,
  },
};
