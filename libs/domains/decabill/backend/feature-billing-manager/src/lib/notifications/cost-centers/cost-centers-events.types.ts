import type { BillingNotificationEventType } from '../billing-notification.events';

export type CostCentersEventType = Extract<BillingNotificationEventType, `cost_center.${string}`>;
