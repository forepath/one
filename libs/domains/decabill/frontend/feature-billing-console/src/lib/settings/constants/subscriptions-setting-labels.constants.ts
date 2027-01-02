import type { SettingLabel } from '@forepath/shared/frontend/util-contributor-ui';

export const SUBSCRIPTIONS_SETTING_LABELS: Readonly<Record<string, SettingLabel>> = {
  CONFIG_CHANGE_PROCESSING_TIMEOUT_MS: {
    title: $localize`:@@featureBillingSettings-title-CONFIG_CHANGE_PROCESSING_TIMEOUT_MS:Configuration change timeout (ms)`,
    description: $localize`:@@featureBillingSettings-description-CONFIG_CHANGE_PROCESSING_TIMEOUT_MS:Stuck configuration changes are reclaimed after this time.`,
  },
  REMINDER_DAYS: {
    title: $localize`:@@featureBillingSettings-title-REMINDER_DAYS:Renewal reminder (days)`,
    description: $localize`:@@featureBillingSettings-description-REMINDER_DAYS:Days before renewal to send a reminder.`,
  },
  BILLING_METER_COLLECT_ENABLED: {
    title: $localize`:@@featureBillingSettings-title-BILLING_METER_COLLECT_ENABLED:Meter collection`,
    description: $localize`:@@featureBillingSettings-description-BILLING_METER_COLLECT_ENABLED:Collects usage meters of subscriptions.`,
  },
  BILLING_SCHEDULER_INTERVAL: {
    title: $localize`:@@featureBillingSettings-title-BILLING_SCHEDULER_INTERVAL:Subscription billing: interval`,
    description: $localize`:@@featureBillingSettings-description-BILLING_SCHEDULER_INTERVAL:How often the coordinator runs (e.g. 60000 or 1m).`,
  },
  BILLING_SCHEDULER_BATCH_SIZE: {
    title: $localize`:@@featureBillingSettings-title-BILLING_SCHEDULER_BATCH_SIZE:Subscription billing: batch size`,
    description: $localize`:@@featureBillingSettings-description-BILLING_SCHEDULER_BATCH_SIZE:Items processed per run.`,
  },
  EXPIRATION_SCHEDULER_INTERVAL: {
    title: $localize`:@@featureBillingSettings-title-EXPIRATION_SCHEDULER_INTERVAL:Subscription expiration: interval`,
    description: $localize`:@@featureBillingSettings-description-EXPIRATION_SCHEDULER_INTERVAL:How often the coordinator runs (e.g. 60000 or 1m).`,
  },
  EXPIRATION_SCHEDULER_BATCH_SIZE: {
    title: $localize`:@@featureBillingSettings-title-EXPIRATION_SCHEDULER_BATCH_SIZE:Subscription expiration: batch size`,
    description: $localize`:@@featureBillingSettings-description-EXPIRATION_SCHEDULER_BATCH_SIZE:Items processed per run.`,
  },
  INSTANT_CANCEL_SCHEDULER_INTERVAL: {
    title: $localize`:@@featureBillingSettings-title-INSTANT_CANCEL_SCHEDULER_INTERVAL:Instant cancellation: interval`,
    description: $localize`:@@featureBillingSettings-description-INSTANT_CANCEL_SCHEDULER_INTERVAL:How often the coordinator runs (e.g. 60000 or 1m).`,
  },
  INSTANT_CANCEL_SCHEDULER_BATCH_SIZE: {
    title: $localize`:@@featureBillingSettings-title-INSTANT_CANCEL_SCHEDULER_BATCH_SIZE:Instant cancellation: batch size`,
    description: $localize`:@@featureBillingSettings-description-INSTANT_CANCEL_SCHEDULER_BATCH_SIZE:Items processed per run.`,
  },
  CONFIG_CHANGE_SCHEDULER_INTERVAL: {
    title: $localize`:@@featureBillingSettings-title-CONFIG_CHANGE_SCHEDULER_INTERVAL:Configuration changes: interval`,
    description: $localize`:@@featureBillingSettings-description-CONFIG_CHANGE_SCHEDULER_INTERVAL:How often the coordinator runs (e.g. 60000 or 1m).`,
  },
  CONFIG_CHANGE_SCHEDULER_BATCH_SIZE: {
    title: $localize`:@@featureBillingSettings-title-CONFIG_CHANGE_SCHEDULER_BATCH_SIZE:Configuration changes: batch size`,
    description: $localize`:@@featureBillingSettings-description-CONFIG_CHANGE_SCHEDULER_BATCH_SIZE:Items processed per run.`,
  },
  REMINDER_SCHEDULER_INTERVAL: {
    title: $localize`:@@featureBillingSettings-title-REMINDER_SCHEDULER_INTERVAL:Renewal reminders: interval`,
    description: $localize`:@@featureBillingSettings-description-REMINDER_SCHEDULER_INTERVAL:How often the coordinator runs (e.g. 60000 or 1m).`,
  },
  REMINDER_SCHEDULER_BATCH_SIZE: {
    title: $localize`:@@featureBillingSettings-title-REMINDER_SCHEDULER_BATCH_SIZE:Renewal reminders: batch size`,
    description: $localize`:@@featureBillingSettings-description-REMINDER_SCHEDULER_BATCH_SIZE:Items processed per run.`,
  },
  BACKORDER_RETRY_INTERVAL_MS: {
    title: $localize`:@@featureBillingSettings-title-BACKORDER_RETRY_INTERVAL_MS:Backorder retries: interval`,
    description: $localize`:@@featureBillingSettings-description-BACKORDER_RETRY_INTERVAL_MS:How often the coordinator runs (e.g. 60000 or 1m).`,
  },
  BACKORDER_RETRY_BATCH_SIZE: {
    title: $localize`:@@featureBillingSettings-title-BACKORDER_RETRY_BATCH_SIZE:Backorder retries: batch size`,
    description: $localize`:@@featureBillingSettings-description-BACKORDER_RETRY_BATCH_SIZE:Items processed per run.`,
  },
  SUBSCRIPTION_UPDATE_SCHEDULER_INTERVAL: {
    title: $localize`:@@featureBillingSettings-title-SUBSCRIPTION_UPDATE_SCHEDULER_INTERVAL:Subscription updates: interval`,
    description: $localize`:@@featureBillingSettings-description-SUBSCRIPTION_UPDATE_SCHEDULER_INTERVAL:How often the coordinator runs (e.g. 60000 or 1m).`,
  },
  BILLING_METER_COLLECT_INTERVAL: {
    title: $localize`:@@featureBillingSettings-title-BILLING_METER_COLLECT_INTERVAL:Meter collection: interval`,
    description: $localize`:@@featureBillingSettings-description-BILLING_METER_COLLECT_INTERVAL:How often the coordinator runs (e.g. 60000 or 1m).`,
  },
  BILLING_METER_COLLECT_BATCH_SIZE: {
    title: $localize`:@@featureBillingSettings-title-BILLING_METER_COLLECT_BATCH_SIZE:Meter collection: batch size`,
    description: $localize`:@@featureBillingSettings-description-BILLING_METER_COLLECT_BATCH_SIZE:Items processed per run.`,
  },
};
