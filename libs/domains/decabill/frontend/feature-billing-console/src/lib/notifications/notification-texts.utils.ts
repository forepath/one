import type {
  NotificationLink,
  ServerNotificationEvent,
} from '@forepath/shared/frontend/data-access-notification-center';
import {
  type NotificationFormat,
  notificationNumberParam,
  notificationParam,
} from '@forepath/shared/frontend/feature-notification-center';

export const toLink = (
  commands: readonly unknown[],
  queryParams?: NotificationLink['queryParams'],
): NotificationLink => ({
  commands,
  ...(queryParams ? { queryParams } : {}),
});

/** Number of an entry or its short id (`''` without either). */
export function numberOf(event: ServerNotificationEvent, numberKey: string, idKey?: string): string {
  return notificationParam(event, numberKey) || (idKey ? notificationParam(event, idKey).slice(0, 8) : '');
}

export function moneyOf(event: ServerNotificationEvent, format: NotificationFormat, key = 'totalGross'): string {
  return format.money(notificationParam(event, key), notificationParam(event, 'currency') || 'EUR');
}

export function periodOf(event: ServerNotificationEvent): string {
  const year = notificationParam(event, 'periodYear');
  const month = notificationNumberParam(event, 'periodMonth');

  return month > 0 ? `${String(month).padStart(2, '0')}/${year}` : year;
}

export const addonNameOf = (event: ServerNotificationEvent): string =>
  notificationParam(event, 'addonName') || notificationParam(event, 'addonKey');
