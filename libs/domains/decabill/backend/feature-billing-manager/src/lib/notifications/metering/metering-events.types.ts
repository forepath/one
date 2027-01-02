import type { BillingNotificationEventType } from '../billing-notification.events';

export type MeteringEventType = Extract<
  BillingNotificationEventType,
  `meter.${string}` | `usage.${string}` | `${string}.meter_${string}`
>;
