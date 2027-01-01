import type { NotificationsModuleOptions } from '../interfaces/notifications-module.options';

/** Runs a delivery inside the tenant it belongs to. Applications without tenants run it directly. */
export function runInNotificationScope<T>(
  options: Pick<NotificationsModuleOptions, 'runInScope'>,
  scopeKey: string,
  work: () => Promise<T>,
): Promise<T> {
  return options.runInScope ? options.runInScope(scopeKey, work) : work();
}
