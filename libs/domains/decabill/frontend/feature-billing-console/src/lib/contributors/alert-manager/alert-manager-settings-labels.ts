import type { SettingLabel } from '@forepath/shared/frontend/feature-settings';

/** Localized labels of the Alerts settings (declared by the backend add-on module). */
export const ALERT_SETTING_LABELS: Record<string, SettingLabel> = {
  BILLING_ALERTS_MAX_CHANNELS: {
    title: $localize`:@@featureBillingSettings-title-BILLING_ALERTS_MAX_CHANNELS:Channels per customer`,
    description: $localize`:@@featureBillingSettings-description-BILLING_ALERTS_MAX_CHANNELS:How many notification channels a customer can add besides the login email.`,
  },
  BILLING_ALERTS_MAX_PRESETS: {
    title: $localize`:@@featureBillingSettings-title-BILLING_ALERTS_MAX_PRESETS:Presets per customer`,
    description: $localize`:@@featureBillingSettings-description-BILLING_ALERTS_MAX_PRESETS:How many alert presets a customer can create.`,
  },
  BILLING_ALERTS_MAX_RULES: {
    title: $localize`:@@featureBillingSettings-title-BILLING_ALERTS_MAX_RULES:Alerts per service`,
    description: $localize`:@@featureBillingSettings-description-BILLING_ALERTS_MAX_RULES:How many own alerts and alerts of presets a service can have.`,
  },
  BILLING_ALERTS_MESSAGES_PER_HOUR: {
    title: $localize`:@@featureBillingSettings-title-BILLING_ALERTS_MESSAGES_PER_HOUR:Messages per channel and hour`,
    description: $localize`:@@featureBillingSettings-description-BILLING_ALERTS_MESSAGES_PER_HOUR:More messages to the same channel are left out and listed as not sent.`,
  },
  BILLING_ALERTS_CUSTOMER_MESSAGES_PER_HOUR: {
    title: $localize`:@@featureBillingSettings-title-BILLING_ALERTS_CUSTOMER_MESSAGES_PER_HOUR:Messages per customer and hour`,
    description: $localize`:@@featureBillingSettings-description-BILLING_ALERTS_CUSTOMER_MESSAGES_PER_HOUR:Applies to all channels of a customer together. Further messages are listed as not sent.`,
  },
  BILLING_ALERTS_HISTORY_DAYS: {
    title: $localize`:@@featureBillingSettings-title-BILLING_ALERTS_HISTORY_DAYS:History: retention (days)`,
    description: $localize`:@@featureBillingSettings-description-BILLING_ALERTS_HISTORY_DAYS:Resolved alerts and sent messages older than this are deleted.`,
  },
  BILLING_ALERTS_CONCURRENCY: {
    title: $localize`:@@featureBillingSettings-title-BILLING_ALERTS_CONCURRENCY:Services checked in parallel`,
    description: $localize`:@@featureBillingSettings-description-BILLING_ALERTS_CONCURRENCY:Applies to checking alerts and to collecting server metrics.`,
  },
  BILLING_ALERTS_PROVIDER_CALLS: {
    title: $localize`:@@featureBillingSettings-title-BILLING_ALERTS_PROVIDER_CALLS:Provider requests per minute`,
    description: $localize`:@@featureBillingSettings-description-BILLING_ALERTS_PROVIDER_CALLS:Requests to providers for metrics in one minute; every period that is read counts. Services over the limit wait for the next one.`,
  },
};
