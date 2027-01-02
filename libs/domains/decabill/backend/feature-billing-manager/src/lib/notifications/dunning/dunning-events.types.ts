import type { BillingNotificationEventType } from '../billing-notification.events';

export type DunningEventType = Extract<
  BillingNotificationEventType,
  `dunning_notice.${string}` | `dunning_case.${string}` | `collection_case.${string}` | `dunning_level.${string}`
>;
