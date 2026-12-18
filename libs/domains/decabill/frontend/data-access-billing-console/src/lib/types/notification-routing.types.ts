/**
 * Custom notification routing of a customer profile: a recipient (plus carbon copies) per notification group, used
 * instead of the profile email for the emails of that group. Unset groups fall back to the profile email, then to the
 * account email.
 */
export type NotificationRoutingGroup = 'invoicing' | 'payments' | 'sales' | 'contracts' | 'service';

/** Groups in display order. */
export const NOTIFICATION_ROUTING_GROUPS: readonly NotificationRoutingGroup[] = [
  'invoicing',
  'payments',
  'sales',
  'contracts',
  'service',
];

/** Maximum number of carbon-copy addresses of one route (enforced by the API). */
export const NOTIFICATION_ROUTE_MAX_CC = 20;

export interface NotificationRoute {
  email: string;
  cc: string[];
}

/** Routes by group; groups without a route are absent. */
export type NotificationRouting = Partial<Record<NotificationRoutingGroup, NotificationRoute>>;

/** Editable form state of one route (blank entries are dropped on save). */
export interface NotificationRouteForm {
  email: string;
  cc: string[];
}

export type NotificationRoutingForm = Record<NotificationRoutingGroup, NotificationRouteForm>;

export function emptyNotificationRouteForm(): NotificationRouteForm {
  return { email: '', cc: [] };
}

/** Form state of a stored routing (every group present). */
export function toNotificationRoutingForm(routing: NotificationRouting | null | undefined): NotificationRoutingForm {
  return Object.fromEntries(
    NOTIFICATION_ROUTING_GROUPS.map((group) => [group, toNotificationRouteForm(routing?.[group])]),
  ) as NotificationRoutingForm;
}

export function toNotificationRouteForm(route: NotificationRoute | null | undefined): NotificationRouteForm {
  return { email: route?.email ?? '', cc: [...(route?.cc ?? [])] };
}

/** Route payload of a form: trimmed, blank carbon copies dropped; `null` when there is neither recipient nor copy. */
export function fromNotificationRouteForm(form: NotificationRouteForm | null | undefined): NotificationRoute | null {
  const email = form?.email?.trim() ?? '';
  const cc = (form?.cc ?? []).map((entry) => entry.trim()).filter((entry) => entry !== '');

  return email || cc.length > 0 ? { email, cc } : null;
}

/** Routing payload of a form (replaces the stored routing as a whole). */
export function fromNotificationRoutingForm(form: NotificationRoutingForm | null | undefined): NotificationRouting {
  const routing: NotificationRouting = {};

  for (const group of NOTIFICATION_ROUTING_GROUPS) {
    const route = fromNotificationRouteForm(form?.[group]);

    if (route) {
      routing[group] = route;
    }
  }

  return routing;
}

/** Number of groups with a recipient. */
export function countNotificationRoutes(
  routing: NotificationRouting | NotificationRoutingForm | null | undefined,
): number {
  return NOTIFICATION_ROUTING_GROUPS.filter((group) => (routing?.[group]?.email ?? '').trim() !== '').length;
}
