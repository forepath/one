import {
  NOTIFICATION_ROUTING_GROUPS,
  type NotificationRoutingGroup,
} from '../constants/notification-routing.constants';
import type { NotificationRoute, NotificationRouting } from '../types/notification-routing.types';

const cleanAddress = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

/**
 * A stored or submitted route without blanks, without the recipient among the copies and without duplicates. `null`
 * when there is no recipient.
 */
export function normalizeNotificationRoute(value: unknown): NotificationRoute | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;

  const { email: rawEmail, cc: rawCc } = value as { email?: unknown; cc?: unknown };
  const email = cleanAddress(rawEmail);

  if (!email) return null;

  const seen = new Set<string>([email.toLowerCase()]);
  const cc: string[] = [];

  for (const entry of Array.isArray(rawCc) ? rawCc : []) {
    const address = cleanAddress(entry);
    const key = address.toLowerCase();

    if (!address || seen.has(key)) continue;

    seen.add(key);
    cc.push(address);
  }

  return { email, cc };
}

/** Unknown groups and routes without a recipient are dropped. */
export function normalizeNotificationRouting(value: unknown): NotificationRouting {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};

  const result: NotificationRouting = {};

  for (const group of NOTIFICATION_ROUTING_GROUPS) {
    const route = normalizeNotificationRoute((value as Record<string, unknown>)[group]);

    if (route) result[group] = route;
  }

  return result;
}

const routeKey = (route: NotificationRoute | null | undefined): string =>
  route
    ? [route.email, ...[...route.cc].sort((a, b) => a.localeCompare(b))].map((entry) => entry.toLowerCase()).join(',')
    : '';

/** Groups whose route differs. */
export function changedNotificationRoutingGroups(
  previous: NotificationRouting | null | undefined,
  next: NotificationRouting | null | undefined,
): NotificationRoutingGroup[] {
  return NOTIFICATION_ROUTING_GROUPS.filter((group) => routeKey(previous?.[group]) !== routeKey(next?.[group]));
}
