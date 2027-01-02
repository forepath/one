import { NOTIFICATION_ROUTING_GROUPS } from '../constants/notification-routing.constants';
import type { NotificationRouteForm, NotificationRoutingForm } from '../types/notification-routing-form.types';
import type { NotificationRoute, NotificationRouting } from '../types/notification-routing.types';

export function toNotificationRouteForm(route: NotificationRoute | null | undefined): NotificationRouteForm {
  return { email: route?.email ?? '', cc: [...(route?.cc ?? [])] };
}

/** With every group, also those without a route. */
export function toNotificationRoutingForm(routing: NotificationRouting | null | undefined): NotificationRoutingForm {
  return Object.fromEntries(
    NOTIFICATION_ROUTING_GROUPS.map((group) => [group, toNotificationRouteForm(routing?.[group])]),
  ) as NotificationRoutingForm;
}

/** `null` when there is neither a recipient nor a copy. Copies without a recipient are refused by the API. */
export function fromNotificationRouteForm(form: NotificationRouteForm | null | undefined): NotificationRoute | null {
  const email = form?.email?.trim() ?? '';
  const cc = (form?.cc ?? []).map((entry) => entry.trim()).filter((entry) => entry !== '');

  return email || cc.length > 0 ? { email, cc } : null;
}

/** Replaces the stored routes as a whole. */
export function fromNotificationRoutingForm(form: NotificationRoutingForm | null | undefined): NotificationRouting {
  return Object.fromEntries(
    NOTIFICATION_ROUTING_GROUPS.flatMap((group) => {
      const route = fromNotificationRouteForm(form?.[group]);

      return route ? [[group, route]] : [];
    }),
  );
}
