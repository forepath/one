import type { SettingLabel } from '@forepath/shared/frontend/util-contributor-ui';

export const SPOOLER_SETTING_LABELS: Readonly<Record<string, SettingLabel>> = {
  BILLING_SPOOLER_RETENTION_DAYS: {
    title: $localize`:@@featureBillingSettings-title-BILLING_SPOOLER_RETENTION_DAYS:Spooler retention (days)`,
    description: $localize`:@@featureBillingSettings-description-BILLING_SPOOLER_RETENTION_DAYS:Finished spool jobs and their files are removed after this many days.`,
  },
  SPOOLER_COORDINATOR_INTERVAL: {
    title: $localize`:@@featureBillingSettings-title-SPOOLER_COORDINATOR_INTERVAL:Spooler: interval`,
    description: $localize`:@@featureBillingSettings-description-SPOOLER_COORDINATOR_INTERVAL:How often stuck spool jobs are re-queued and old ones removed (e.g. 60000 or 1m).`,
  },
};
