import type { SettingLabel } from '@forepath/shared/frontend/util-contributor-ui';

export const COST_CENTERS_SETTING_LABELS: Readonly<Record<string, SettingLabel>> = {
  BILLING_COST_CENTER_ALLOCATION_AUTO_RUN: {
    title: $localize`:@@featureBillingSettings-title-BILLING_COST_CENTER_ALLOCATION_AUTO_RUN:Automatic allocations`,
    description: $localize`:@@featureBillingSettings-description-BILLING_COST_CENTER_ALLOCATION_AUTO_RUN:Books all active allocation keys for the previous month automatically.`,
  },
  BILLING_COST_CENTER_ALLOCATION_CRON: {
    title: $localize`:@@featureBillingSettings-title-BILLING_COST_CENTER_ALLOCATION_CRON:Automatic allocation schedule`,
    description: $localize`:@@featureBillingSettings-description-BILLING_COST_CENTER_ALLOCATION_CRON:When automatic allocations for the previous month run.`,
  },
  BILLING_COST_CENTER_CATCH_UP_INTERVAL_MS: {
    title: $localize`:@@featureBillingSettings-title-BILLING_COST_CENTER_CATCH_UP_INTERVAL_MS:Cost center booking interval`,
    description: $localize`:@@featureBillingSettings-description-BILLING_COST_CENTER_CATCH_UP_INTERVAL_MS:How often issued documents are booked onto cost centers.`,
  },
};
