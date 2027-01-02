import type { BillingNotificationEventType } from '../billing-notification.events';

export type CloudAccountsEventType = Extract<BillingNotificationEventType, `customer_cloud_account.${string}`>;
