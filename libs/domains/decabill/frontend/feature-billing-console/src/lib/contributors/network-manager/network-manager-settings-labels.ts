import type { SettingLabel } from '@forepath/shared/frontend/feature-settings';

/** Localized labels of the Network Manager settings (declared by the backend add-on module). */
export const NETWORK_MANAGER_SETTING_LABELS: Record<string, SettingLabel> = {
  BILLING_NETWORK_MANAGER_COLLECT_INTERVAL: {
    title: $localize`:@@featureBillingSettings-title-BILLING_NETWORK_MANAGER_COLLECT_INTERVAL:Network state interval (ms)`,
    description: $localize`:@@featureBillingSettings-description-BILLING_NETWORK_MANAGER_COLLECT_INTERVAL:How often firewall and network state is collected.`,
  },
  BILLING_NETWORK_MANAGER_COLLECT_CONCURRENCY: {
    title: $localize`:@@featureBillingSettings-title-BILLING_NETWORK_MANAGER_COLLECT_CONCURRENCY:Network state concurrency`,
    description: $localize`:@@featureBillingSettings-description-BILLING_NETWORK_MANAGER_COLLECT_CONCURRENCY:Parallel network state requests.`,
  },
  BILLING_NETWORK_MANAGER_CHANGE_RETENTION_DAYS: {
    title: $localize`:@@featureBillingSettings-title-BILLING_NETWORK_MANAGER_CHANGE_RETENTION_DAYS:Network change history: retention (days)`,
    description: $localize`:@@featureBillingSettings-description-BILLING_NETWORK_MANAGER_CHANGE_RETENTION_DAYS:Firewall and network changes older than this are deleted from the history.`,
  },
};
