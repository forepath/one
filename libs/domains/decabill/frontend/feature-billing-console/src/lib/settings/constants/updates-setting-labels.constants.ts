import type { SettingLabel } from '@forepath/shared/frontend/util-contributor-ui';

export const UPDATES_SETTING_LABELS: Readonly<Record<string, SettingLabel>> = {
  UPDATE_CHECK_CRON: {
    title: $localize`:@@featureBillingSettings-title-UPDATE_CHECK_CRON:Update check schedule`,
    description: $localize`:@@featureBillingSettings-description-UPDATE_CHECK_CRON:Cron expression of the release check.`,
  },
  UPDATE_CHECK_TIMEZONE: {
    title: $localize`:@@featureBillingSettings-title-UPDATE_CHECK_TIMEZONE:Update check time zone`,
    description: $localize`:@@featureBillingSettings-description-UPDATE_CHECK_TIMEZONE:Time zone of the update check schedule.`,
  },
};
