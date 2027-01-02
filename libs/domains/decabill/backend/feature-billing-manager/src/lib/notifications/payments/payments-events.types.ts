import type { BillingNotificationEventType } from '../billing-notification.events';

export type PaymentsEventType = Extract<
  BillingNotificationEventType,
  `payment.${string}` | `auto_billing.${string}` | `payment_method.${string}`
>;
