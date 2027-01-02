import type { BillingNotificationEventType } from '../billing-notification.events';

export type InventoryEventType = Extract<
  BillingNotificationEventType,
  | `article.${string}`
  | `inventory_movement.${string}`
  | `withdrawal_request.${string}`
  | `inventory_lending.${string}`
  | `warehouse.${string}`
>;
