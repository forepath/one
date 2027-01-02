import type { NotificationRoutingGroup } from '../constants/notification-routing.constants';

/** A route while somebody edits it. Blank entries are dropped when saving. */
export interface NotificationRouteForm {
  email: string;
  cc: string[];
}

export type NotificationRoutingForm = Record<NotificationRoutingGroup, NotificationRouteForm>;
