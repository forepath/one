import type { BillingNotificationEventType } from '../billing-notification.events';

export type VehiclesEventType = Extract<BillingNotificationEventType, `vehicle.${string}`>;
