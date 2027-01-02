import type { BillingNotificationEventType } from '../billing-notification.events';

export type ShippingEventType = Extract<BillingNotificationEventType, `shipment.${string}`>;
