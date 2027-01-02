import type { NotificationRoutingGroup } from '../constants/notification-routing.constants';

/** A recipient and its carbon copies. */
export interface NotificationRoute {
  email: string;
  cc: string[];
}

/** Routes of a customer. Groups without a route are missing. */
export type NotificationRouting = Partial<Record<NotificationRoutingGroup, NotificationRoute>>;
