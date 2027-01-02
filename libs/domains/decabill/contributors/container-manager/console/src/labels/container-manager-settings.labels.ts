import type { SettingLabel } from '@forepath/shared/frontend/util-contributor-ui';

/** Words of the settings that the backend part declares. */
export const CONTAINER_MANAGER_SETTING_LABELS: Record<string, SettingLabel> = {
  BILLING_CONTAINER_MANAGER_COLLECT_INTERVAL: {
    title: $localize`:@@container-manager-setting-title-BILLING_CONTAINER_MANAGER_COLLECT_INTERVAL:Container usage interval (ms)`,
    description: $localize`:@@container-manager-setting-description-BILLING_CONTAINER_MANAGER_COLLECT_INTERVAL:How often container usage is collected.`,
  },
  BILLING_CONTAINER_MANAGER_COLLECT_CONCURRENCY: {
    title: $localize`:@@container-manager-setting-title-BILLING_CONTAINER_MANAGER_COLLECT_CONCURRENCY:Container usage concurrency`,
    description: $localize`:@@container-manager-setting-description-BILLING_CONTAINER_MANAGER_COLLECT_CONCURRENCY:Parallel container usage requests.`,
  },
  BILLING_CONTAINER_MANAGER_STATS_RETENTION_DAYS: {
    title: $localize`:@@container-manager-setting-title-BILLING_CONTAINER_MANAGER_STATS_RETENTION_DAYS:Container usage history: retention (days)`,
    description: $localize`:@@container-manager-setting-description-BILLING_CONTAINER_MANAGER_STATS_RETENTION_DAYS:Container usage samples older than this are deleted.`,
  },
};
