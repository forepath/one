import type { BillingNotificationEventType } from '../billing-notification.events';

export type ServersEventType = Extract<BillingNotificationEventType, `node_agent.${string}` | `node_action.${string}`>;
