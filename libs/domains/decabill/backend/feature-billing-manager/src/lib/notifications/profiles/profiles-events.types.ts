import type { BillingNotificationEventType } from '../billing-notification.events';

export type ProfilesEventType = Extract<
  BillingNotificationEventType,
  | `customer_trust.${string}`
  | `customer_profile.${string}`
  | `supplier_trust.${string}`
  | `employee_profile.${string}`
  | `employee_trust.${string}`
  | `customer_reference.${string}`
>;
