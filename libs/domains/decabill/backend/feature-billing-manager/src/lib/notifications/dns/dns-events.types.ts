import type { BillingNotificationEventType } from '../billing-notification.events';

export type DnsEventType = Extract<
  BillingNotificationEventType,
  `dns_zone.${string}` | `customer_dns_account.${string}`
>;
