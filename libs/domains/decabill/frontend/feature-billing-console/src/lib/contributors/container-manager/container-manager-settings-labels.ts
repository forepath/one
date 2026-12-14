import type { SettingLabel } from '@forepath/shared/frontend/feature-settings';

/** Localized labels of the Container Manager settings (declared by the backend add-on module). */
export const CONTAINER_MANAGER_SETTING_LABELS: Record<string, SettingLabel> = {
  BILLING_CONTAINER_MANAGER_COLLECT_INTERVAL: {
    title: $localize`:@@featureBillingSettings-title-BILLING_CONTAINER_MANAGER_COLLECT_INTERVAL:Container usage interval (ms)`,
    description: $localize`:@@featureBillingSettings-description-BILLING_CONTAINER_MANAGER_COLLECT_INTERVAL:How often container usage is collected.`,
  },
  BILLING_CONTAINER_MANAGER_COLLECT_CONCURRENCY: {
    title: $localize`:@@featureBillingSettings-title-BILLING_CONTAINER_MANAGER_COLLECT_CONCURRENCY:Container usage concurrency`,
    description: $localize`:@@featureBillingSettings-description-BILLING_CONTAINER_MANAGER_COLLECT_CONCURRENCY:Parallel container usage requests.`,
  },
  BILLING_CONTAINER_MANAGER_STATS_RETENTION_DAYS: {
    title: $localize`:@@featureBillingSettings-title-BILLING_CONTAINER_MANAGER_STATS_RETENTION_DAYS:Container usage history: retention (days)`,
    description: $localize`:@@featureBillingSettings-description-BILLING_CONTAINER_MANAGER_STATS_RETENTION_DAYS:Container usage samples older than this are deleted.`,
  },
};
