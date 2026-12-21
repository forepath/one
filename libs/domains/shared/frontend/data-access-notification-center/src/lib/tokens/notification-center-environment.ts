import { InjectionToken } from '@angular/core';
import type { Observable } from 'rxjs';

import type { NotifyOptions, ServerNotificationEvent } from '../types/notification-center.types';

/**
 * Environment of the live notification channel. Optional: without it the notification center still shows the
 * console's own feedback (toasts + history), only server events are missing.
 *
 * @example
 * ```typescript
 * {
 *   provide: NOTIFICATION_CENTER_ENVIRONMENT,
 *   useFactory: (env: Environment) => ({
 *     websocketUrl: resolveApiWebsocketUrl(env.billing.urls.websocket, 'notifications'),
 *     socketHeaders: { 'X-Tenant': env.billing.tenantId },
 *     socketAuthExtra: { tenantId: env.billing.tenantId },
 *   }),
 *   deps: [ENVIRONMENT],
 * }
 * ```
 */
export interface NotificationCenterEnvironment {
  /** Socket.IO URL including the namespace (e.g. `http://localhost:3100/socket/notifications`). */
  websocketUrl: string;
  /** Base REST API URL (no trailing slash) of the stored history; without it only live events are shown. */
  apiUrl?: string;
  /** Path of the history endpoints below `apiUrl` (default `in-app-notifications`). */
  historyPath?: string;
  /** Extra handshake headers (e.g. `X-Tenant`). */
  socketHeaders?: Record<string, string>;
  /** Extra handshake `auth` fields (e.g. `tenantId`), merged into the resolved auth payload. */
  socketAuthExtra?: Record<string, string>;
}

export const NOTIFICATION_CENTER_ENVIRONMENT = new InjectionToken<NotificationCenterEnvironment>(
  'NotificationCenterEnvironment',
);

/** Socket.IO `auth` payload, or the callback form (re-evaluated on every (re)connect). */
export type NotificationCenterSocketAuth =
  | Record<string, unknown>
  | ((callback: (data: Record<string, unknown>) => void) => void);

/** Resolves the handshake `auth` on every (re)connect (`null` = not signed in). */
export type NotificationCenterSocketAuthResolver = () => Observable<NotificationCenterSocketAuth | null>;

export const NOTIFICATION_CENTER_SOCKET_AUTH = new InjectionToken<NotificationCenterSocketAuthResolver>(
  'NotificationCenterSocketAuth',
);

/**
 * Turns a server event into a notification (texts from the presenters of the feature library); `null` drops it.
 * Provided by `provideNotificationCenter()` of the feature library.
 */
export type NotificationEventRenderer = (event: ServerNotificationEvent) => NotifyOptions | null;

export const NOTIFICATION_EVENT_RENDERER = new InjectionToken<NotificationEventRenderer>('NotificationEventRenderer');

/** Product name used as OS notification title when an entry has none. */
export const NOTIFICATION_CENTER_APP_NAME = new InjectionToken<string>('NotificationCenterAppName', {
  providedIn: 'root',
  factory: () => '',
});
