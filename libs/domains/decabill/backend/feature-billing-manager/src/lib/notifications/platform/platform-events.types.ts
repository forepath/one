import type { BillingNotificationEventType } from '../billing-notification.events';

export type PlatformEventType = Extract<
  BillingNotificationEventType,
  `user.${string}` | `mcp.${string}` | `setting.${string}` | `application.${string}` | `action_center.${string}`
>;
