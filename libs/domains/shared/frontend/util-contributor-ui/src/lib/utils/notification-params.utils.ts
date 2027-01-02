import type { ServerNotificationEvent } from '../types/notification-presenters.types';

/** Event parameter as display text (`''` when missing). */
export function notificationParam(event: Pick<ServerNotificationEvent, 'params'>, key: string): string {
  const value = event.params?.[key];

  return value === null || value === undefined ? '' : String(value);
}

/** Numeric event parameter (`0` when missing or not a number). */
export function notificationNumberParam(event: Pick<ServerNotificationEvent, 'params'>, key: string): number {
  const value = Number(event.params?.[key]);

  return Number.isFinite(value) ? value : 0;
}
