import { DOCUMENT } from '@angular/common';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { type Action, Store } from '@ngrx/store';
import {
  catchError,
  concatMap,
  EMPTY,
  filter,
  from,
  map,
  mergeMap,
  Observable,
  of,
  switchMap,
  take,
  tap,
  withLatestFrom,
} from 'rxjs';
import { io, Socket } from 'socket.io-client';

import { NotificationHistoryService } from '../../services/notification-history.service';
import {
  NOTIFICATION_CENTER_APP_NAME,
  NOTIFICATION_CENTER_ENVIRONMENT,
  NOTIFICATION_CENTER_SOCKET_AUTH,
  NOTIFICATION_EVENT_RENDERER,
  type NotificationCenterSocketAuth,
} from '../../tokens/notification-center-environment';
import type {
  DesktopNotificationPermission,
  NotificationEntry,
  NotificationStateChange,
  ServerNotificationEvent,
} from '../../types/notification-center.types';
import { buildNotificationEntry } from '../../utils/notification-entry.utils';

import {
  clearNotifications,
  connectNotificationCenter,
  desktopNotificationPermissionChanged,
  loadNotificationHistory,
  markAllNotificationsRead,
  markNotificationRead,
  notificationHistoryLoaded,
  notificationStateReceived,
  removeNotification,
  disconnectNotificationCenter,
  notificationAdded,
  notificationCenterConnected,
  notificationCenterConnectionLost,
  notificationCenterDisconnected,
  notificationCenterReconnecting,
  serverNotificationReceived,
  setDesktopNotificationsEnabled,
} from './notification-center.actions';
import { DESKTOP_NOTIFICATIONS_STORAGE_KEY, readDesktopNotificationPermission } from './notification-center.reducer';
import { selectDesktopNotificationsEnabled, selectNotificationEntries } from './notification-center.selectors';

/** Server → client event names (see the backend `InAppNotificationGatewayBase`). */
export const NOTIFICATION_CENTER_SOCKET_EVENTS = {
  notification: 'notification',
  state: 'notificationState',
  error: 'error',
} as const;

/** Stored entries loaded per (re)connect (the server keeps up to 500 per user). */
const HISTORY_PAGE_SIZE = 200;
const STATE_ACTIONS = new Set(['read', 'read_all', 'removed', 'cleared', 'resolved']);
const SERVER_DISCONNECT_RETRY_MS = 5_000;
const retryTimers = new Set<ReturnType<typeof setTimeout>>();
let notificationSocket: Socket | null = null;

/** Window bridge of the desktop apps (focuses the window when an OS notification is clicked). */
interface DesktopWindowBridge {
  focus?: () => void;
}

function closeSocket(): void {
  for (const timer of retryTimers) {
    clearTimeout(timer);
  }

  retryTimers.clear();

  if (notificationSocket) {
    notificationSocket.removeAllListeners();
    notificationSocket.io.removeAllListeners();
    notificationSocket.disconnect();
    notificationSocket = null;
  }
}

/** Test hook: forget the module-level socket. */
export function resetNotificationCenterSocketForTests(): void {
  closeSocket();
}

/**
 * Live channel of server events: one socket per console tab; the handshake `auth` is resolved on every (re)connect.
 * Without `NOTIFICATION_CENTER_ENVIRONMENT` (e.g. a console without a backend channel) nothing connects.
 */
export const connectNotificationCenter$ = createEffect(
  (
    actions$ = inject(Actions),
    environment = inject(NOTIFICATION_CENTER_ENVIRONMENT, { optional: true }),
    resolveAuth = inject(NOTIFICATION_CENTER_SOCKET_AUTH, { optional: true }),
  ) =>
    actions$.pipe(
      ofType(connectNotificationCenter),
      filter(() => !!environment?.websocketUrl && !notificationSocket?.connected),
      switchMap(() => {
        closeSocket();

        const extra = environment?.socketAuthExtra ?? {};
        const socket = io(environment?.websocketUrl ?? '', {
          transports: ['websocket'],
          reconnection: true,
          reconnectionAttempts: Infinity,
          reconnectionDelay: 1_000,
          reconnectionDelayMax: 30_000,
          randomizationFactor: 0.5,
          extraHeaders: environment?.socketHeaders,
          auth: (callback: (data: Record<string, unknown>) => void) => {
            if (!resolveAuth) {
              callback({ ...extra });

              return;
            }

            resolveAuth()
              .pipe(take(1))
              .subscribe({
                next: (auth: NotificationCenterSocketAuth | null) => {
                  if (!auth) {
                    callback({ ...extra });
                  } else if (typeof auth === 'function') {
                    auth((data) => callback({ ...data, ...extra }));
                  } else {
                    callback({ ...auth, ...extra });
                  }
                },
                error: () => callback({ ...extra }),
              });
          },
        });

        notificationSocket = socket;

        return new Observable<Action>((subscriber) => {
          socket.on('connect', () => subscriber.next(notificationCenterConnected()));
          socket.on(NOTIFICATION_CENTER_SOCKET_EVENTS.notification, (event: ServerNotificationEvent) => {
            if (event && typeof event.id === 'string' && typeof event.type === 'string') {
              subscriber.next(serverNotificationReceived({ event }));
            }
          });
          socket.on(NOTIFICATION_CENTER_SOCKET_EVENTS.state, (state: NotificationStateChange) => {
            if (state && STATE_ACTIONS.has(state.action)) {
              subscriber.next(notificationStateReceived({ state }));
            }
          });
          socket.on('connect_error', (error: Error) =>
            subscriber.next(notificationCenterConnectionLost({ error: error?.message || 'Connection failed' })),
          );
          socket.on('disconnect', (reason: string) => {
            if (reason === 'io client disconnect') {
              return;
            }

            if (reason === 'io server disconnect') {
              subscriber.next(notificationCenterConnectionLost({ error: 'Disconnected by the server' }));

              const retry = setTimeout(() => {
                retryTimers.delete(retry);

                if (notificationSocket === socket) {
                  socket.connect();
                }
              }, SERVER_DISCONNECT_RETRY_MS);

              retryTimers.add(retry);

              return;
            }

            subscriber.next(notificationCenterReconnecting());
          });
          socket.io.on('reconnect_attempt', () => subscriber.next(notificationCenterReconnecting()));

          return () => {
            if (notificationSocket === socket) {
              closeSocket();
            }
          };
        });
      }),
    ),
  { functional: true },
);

export const disconnectNotificationCenter$ = createEffect(
  (actions$ = inject(Actions)) =>
    actions$.pipe(
      ofType(disconnectNotificationCenter),
      tap(() => closeSocket()),
      map(() => notificationCenterDisconnected()),
    ),
  { functional: true },
);

/** Server events become entries through the presenters of the feature library. */
export const renderServerNotification$ = createEffect(
  (actions$ = inject(Actions), renderer = inject(NOTIFICATION_EVENT_RENDERER, { optional: true })) =>
    actions$.pipe(
      ofType(serverNotificationReceived),
      map(({ event }) => {
        const options = renderer?.(event) ?? null;

        if (!options) {
          return null;
        }

        const entry = buildNotificationEntry({
          ...options,
          eventId: event.id,
          type: options.type ?? event.type,
          source: options.source ?? event.source,
          occurredAt: options.occurredAt ?? event.occurredAt,
          persisted: true,
        });

        return notificationAdded({ entry, toast: options.toast !== false });
      }),
      filter((action): action is ReturnType<typeof notificationAdded> => action !== null),
    ),
  { functional: true },
);

/** Every (re)connect loads the stored history: events missed while offline, read state of other tabs / devices. */
export const triggerNotificationHistory$ = createEffect(
  (actions$ = inject(Actions)) =>
    actions$.pipe(
      ofType(notificationCenterConnected),
      map(() => loadNotificationHistory()),
    ),
  { functional: true },
);

export const loadNotificationHistory$ = createEffect(
  (
    actions$ = inject(Actions),
    history = inject(NotificationHistoryService),
    renderer = inject(NOTIFICATION_EVENT_RENDERER, { optional: true }),
  ) =>
    actions$.pipe(
      ofType(loadNotificationHistory),
      filter(() => history.isEnabled()),
      switchMap(() =>
        history.list({ limit: HISTORY_PAGE_SIZE }).pipe(
          map((page) => {
            const entries: NotificationEntry[] = [];

            for (const item of page.items ?? []) {
              const options = renderer?.(item) ?? null;

              if (!options) {
                continue;
              }

              entries.push(
                buildNotificationEntry({
                  ...options,
                  eventId: item.id,
                  type: options.type ?? item.type,
                  source: options.source ?? item.source,
                  occurredAt: item.occurredAt,
                  persisted: true,
                  read: !!item.readAt || !!item.resolvedAt,
                  resolved: !!item.resolvedAt,
                  // History entries are listed, never toasted or raised as OS notifications again.
                  desktop: false,
                }),
              );
            }

            return notificationHistoryLoaded({ entries });
          }),
          // The live channel keeps working; the history simply stays as it is.
          catchError(() => EMPTY),
        ),
      ),
    ),
  { functional: true },
);

/** Read / remove / clear of stored entries go to the server (which syncs the user's other tabs and devices). */
export const syncNotificationChanges$ = createEffect(
  (actions$ = inject(Actions), store = inject(Store), history = inject(NotificationHistoryService)) =>
    actions$.pipe(
      ofType(markNotificationRead, markAllNotificationsRead, removeNotification, clearNotifications),
      filter(() => history.isEnabled()),
      withLatestFrom(store.select(selectNotificationEntries)),
      concatMap(([action, entries]) => {
        let request: Observable<void> | null = null;

        if (action.type === markNotificationRead.type) {
          const entry = entries.find((candidate) => candidate.id === action.id);

          request = entry?.persisted && entry.eventId ? history.markRead({ ids: [entry.eventId] }) : null;
        } else if (action.type === markAllNotificationsRead.type) {
          request = history.markRead({ all: true });
        } else if (action.type === removeNotification.type) {
          request = action.eventId ? history.remove(action.eventId) : null;
        } else {
          request = history.clear();
        }

        return request
          ? request.pipe(
              mergeMap(() => EMPTY),
              // Out of sync (offline, expired session): reload the stored state.
              catchError(() => of(loadNotificationHistory())),
            )
          : EMPTY;
      }),
    ),
  { functional: true },
);

/**
 * Enabling OS notifications asks the browser for permission when it was not granted yet (must run from the switch's
 * click). The answer enables the switch through `desktopNotificationPermissionChanged({ enable: true })`.
 */
export const requestDesktopPermission$ = createEffect(
  (actions$ = inject(Actions)) =>
    actions$.pipe(
      ofType(setDesktopNotificationsEnabled),
      filter(({ enabled }) => enabled && readDesktopNotificationPermission() !== 'granted'),
      switchMap(() => {
        const api = (globalThis as { Notification?: typeof Notification }).Notification;

        if (!api?.requestPermission) {
          return of(desktopNotificationPermissionChanged({ permission: 'unsupported', enable: false }));
        }

        if (readDesktopNotificationPermission() === 'denied') {
          return of(desktopNotificationPermissionChanged({ permission: 'denied', enable: false }));
        }

        return from(Promise.resolve(api.requestPermission()).catch(() => 'denied' as const)).pipe(
          map((result) => {
            const permission: DesktopNotificationPermission =
              result === 'granted' || result === 'denied' ? result : 'default';

            return desktopNotificationPermissionChanged({ permission, enable: permission === 'granted' });
          }),
        );
      }),
    ),
  { functional: true },
);

/** Remembers the OS notification switch for this tab (sessionStorage). */
export const persistDesktopNotifications$ = createEffect(
  (actions$ = inject(Actions), store = inject(Store)) =>
    actions$.pipe(
      ofType(setDesktopNotificationsEnabled, desktopNotificationPermissionChanged),
      switchMap(() => store.select(selectDesktopNotificationsEnabled).pipe(take(1))),
      tap((enabled) => {
        try {
          globalThis.sessionStorage?.setItem(DESKTOP_NOTIFICATIONS_STORAGE_KEY, String(enabled));
        } catch {
          // Storage unavailable: the switch then starts off next time.
        }
      }),
    ),
  { functional: true, dispatch: false },
);

/**
 * OS notification for important server events while the tab is not visible (or the window has no focus). The event
 * id is the notification tag, so several open tabs show one notification. A click focuses the window and opens the
 * entry's link.
 */
export const showDesktopNotification$ = createEffect(
  (
    actions$ = inject(Actions),
    store = inject(Store),
    document = inject(DOCUMENT),
    router = inject(Router),
    appName = inject(NOTIFICATION_CENTER_APP_NAME),
  ) =>
    actions$.pipe(
      ofType(notificationAdded),
      filter(({ entry }) => entry.desktop),
      withLatestFrom(store.select(selectDesktopNotificationsEnabled)),
      switchMap(([{ entry }, enabled]) => {
        const api = (globalThis as { Notification?: typeof Notification }).Notification;
        const hidden = document.visibilityState === 'hidden' || !document.hasFocus?.();

        if (!enabled || !api || api.permission !== 'granted' || !hidden) {
          return EMPTY;
        }

        openDesktopNotification(api, entry, appName, document, router);

        return EMPTY;
      }),
    ),
  { functional: true, dispatch: false },
);

function openDesktopNotification(
  api: typeof Notification,
  entry: NotificationEntry,
  appName: string,
  document: Document,
  router: Router,
): void {
  try {
    const notification = new api(entry.title || appName || entry.message, {
      body: entry.title || appName ? entry.message : undefined,
      tag: entry.eventId ?? entry.id,
    });

    notification.onclick = () => {
      const view = document.defaultView as (Window & { forepathDesktopWindow?: DesktopWindowBridge }) | null;

      view?.forepathDesktopWindow?.focus?.();
      view?.focus();

      if (entry.link) {
        void router.navigate([...entry.link.commands], { queryParams: entry.link.queryParams ?? {} });
      }

      notification.close();
    };
  } catch {
    // Some browsers only allow notifications from a service worker; toasts and the center still show the entry.
  }
}

/** Every effect of the slice, for `provideEffects`. */
export const notificationCenterEffects = {
  connectNotificationCenter$,
  triggerNotificationHistory$,
  loadNotificationHistory$,
  syncNotificationChanges$,
  disconnectNotificationCenter$,
  renderServerNotification$,
  requestDesktopPermission$,
  persistDesktopNotifications$,
  showDesktopNotification$,
};
