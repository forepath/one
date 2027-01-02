import type { SettingLabel } from '@forepath/shared/frontend/util-contributor-ui';

export const INVENTORY_SETTING_LABELS: Readonly<Record<string, SettingLabel>> = {
  INVENTORY_REQUESTS_POLL_INTERVAL: {
    title: $localize`:@@featureBillingSettings-title-INVENTORY_REQUESTS_POLL_INTERVAL:Inventory request interval (ms)`,
    description: $localize`:@@featureBillingSettings-description-INVENTORY_REQUESTS_POLL_INTERVAL:How often new inventory requests are announced.`,
  },
};
