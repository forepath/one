import type { BillingNotificationEventType } from '../billing-notification.events';

export type InvoicesEventType = Extract<BillingNotificationEventType, `invoice.${string}` | `credit_note.${string}`>;
