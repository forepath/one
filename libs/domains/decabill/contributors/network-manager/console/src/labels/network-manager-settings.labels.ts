import type { SettingLabel } from '@forepath/shared/frontend/util-contributor-ui';

/** Localized labels of the settings (declared by the backend add-on module). */
export const NETWORK_MANAGER_SETTING_LABELS: Record<string, SettingLabel> = {
  BILLING_NETWORK_MANAGER_COLLECT_INTERVAL: {
    title: $localize`:@@network-manager-setting-title-BILLING_NETWORK_MANAGER_COLLECT_INTERVAL:Network state interval (ms)`,
    description: $localize`:@@network-manager-setting-description-BILLING_NETWORK_MANAGER_COLLECT_INTERVAL:How often firewall and network state is collected.`,
  },
  BILLING_NETWORK_MANAGER_COLLECT_CONCURRENCY: {
    title: $localize`:@@network-manager-setting-title-BILLING_NETWORK_MANAGER_COLLECT_CONCURRENCY:Network state concurrency`,
    description: $localize`:@@network-manager-setting-description-BILLING_NETWORK_MANAGER_COLLECT_CONCURRENCY:Parallel network state requests.`,
  },
  BILLING_NETWORK_MANAGER_CHANGE_RETENTION_DAYS: {
    title: $localize`:@@network-manager-setting-title-BILLING_NETWORK_MANAGER_CHANGE_RETENTION_DAYS:Network change history: retention (days)`,
    description: $localize`:@@network-manager-setting-description-BILLING_NETWORK_MANAGER_CHANGE_RETENTION_DAYS:Firewall and network changes older than this are deleted from the history.`,
  },
};
