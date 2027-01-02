import type { BillingNotificationEventType } from '../billing-notification.events';

export type ShopEventType = Extract<BillingNotificationEventType, `article_order.${string}` | `checkout.${string}`>;
