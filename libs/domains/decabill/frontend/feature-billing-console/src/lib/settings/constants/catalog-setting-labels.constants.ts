import type { SettingLabel } from '@forepath/shared/frontend/util-contributor-ui';

export const CATALOG_SETTING_LABELS: Readonly<Record<string, SettingLabel>> = {
  BILLING_PRICE_RECALC_ENABLED: {
    title: $localize`:@@featureBillingSettings-title-BILLING_PRICE_RECALC_ENABLED:Daily price recalculation`,
    description: $localize`:@@featureBillingSettings-description-BILLING_PRICE_RECALC_ENABLED:Refreshes opted-in catalog prices from the provider nightly.`,
  },
  BILLING_PRICE_RECALC_CRON: {
    title: $localize`:@@featureBillingSettings-title-BILLING_PRICE_RECALC_CRON:Recalculation schedule`,
    description: $localize`:@@featureBillingSettings-description-BILLING_PRICE_RECALC_CRON:Cron expression of the recalculation.`,
  },
  BILLING_PRICE_RECALC_TIMEZONE: {
    title: $localize`:@@featureBillingSettings-title-BILLING_PRICE_RECALC_TIMEZONE:Recalculation time zone`,
    description: $localize`:@@featureBillingSettings-description-BILLING_PRICE_RECALC_TIMEZONE:Time zone of the schedule and run date.`,
  },
};
