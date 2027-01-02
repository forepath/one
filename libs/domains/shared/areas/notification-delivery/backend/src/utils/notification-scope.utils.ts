import type { NotificationDeliveryOptions } from '../types/notification-delivery-options.types';

/** Runs a delivery inside the tenant it belongs to. Applications without tenants run it directly. */
export function runInNotificationScope<T>(
  options: Pick<NotificationDeliveryOptions, 'runInScope'>,
  scopeKey: string,
  work: () => Promise<T>,
): Promise<T> {
  return options.runInScope ? options.runInScope(scopeKey, work) : work();
}
