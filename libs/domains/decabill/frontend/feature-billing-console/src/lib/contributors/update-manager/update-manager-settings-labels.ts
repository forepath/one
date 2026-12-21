import type { SettingLabel } from '@forepath/shared/frontend/feature-settings';

/** Localized labels of the Update Manager settings (declared by the backend add-on module). */
export const UPDATE_MANAGER_SETTING_LABELS: Record<string, SettingLabel> = {
  BILLING_UPDATE_MANAGER_CHECK_INTERVAL: {
    title: $localize`:@@featureBillingSettings-title-BILLING_UPDATE_MANAGER_CHECK_INTERVAL:Update check interval (ms)`,
    description: $localize`:@@featureBillingSettings-description-BILLING_UPDATE_MANAGER_CHECK_INTERVAL:How often pending updates, held packages and reboot needs are read from the servers.`,
  },
  BILLING_UPDATE_MANAGER_CHECK_CONCURRENCY: {
    title: $localize`:@@featureBillingSettings-title-BILLING_UPDATE_MANAGER_CHECK_CONCURRENCY:Update check concurrency`,
    description: $localize`:@@featureBillingSettings-description-BILLING_UPDATE_MANAGER_CHECK_CONCURRENCY:Servers checked in parallel.`,
  },
  BILLING_UPDATE_MANAGER_RUN_RETENTION_DAYS: {
    title: $localize`:@@featureBillingSettings-title-BILLING_UPDATE_MANAGER_RUN_RETENTION_DAYS:Update task history: retention (days)`,
    description: $localize`:@@featureBillingSettings-description-BILLING_UPDATE_MANAGER_RUN_RETENTION_DAYS:Finished update tasks (and their output on the servers) older than this are deleted.`,
  },
};
