import { inject } from '@angular/core';
import type { Environment } from '@forepath/agenstra/frontend/util-configuration';
import { ENVIRONMENT } from '@forepath/agenstra/frontend/util-configuration';
import { createSocketAuthOption, OidcAuthService, resolveAuthorizationHeader$ } from '@forepath/identity/frontend';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { Store } from '@ngrx/store';
import { filter, fromEvent, map, merge, of, switchMap, tap, withLatestFrom } from 'rxjs';
import { io, Socket } from 'socket.io-client';

import { selectAgentsEntities } from '../agents/agents.selectors';

import { resolveStatusWebsocketUrl } from './notifications-websocket-url';
import {
  connectNotificationsSocket,
  connectNotificationsSocketFailure,
  connectNotificationsSocketSuccess,
  disconnectNotificationsSocket,
  disconnectNotificationsSocketSuccess,
  markEnvironmentRead,
  markChatSessionRead,
  notificationsSocketError,
  notificationsSocketReconnected,
  notificationsSocketReconnectError,
  notificationsSocketReconnectFailed,
  notificationsSocketReconnecting,
  playUnreadNotificationSound,
  setActiveEnvironment,
  setActiveEnvironmentLocal,
  statusPatchReceived,
  statusSnapshotReceived,
} from './notifications.actions';
import { selectActiveEnvironment } from './notifications.selectors';
import type {
  ActiveEnvironment,
  EnvironmentStatus,
  StatusPatchPayload,
  StatusSnapshotPayload,
} from './notifications.types';
import { STATUS_SOCKET_EVENTS } from './status-socket.constants';

export { resolveStatusWebsocketUrl } from './notifications-websocket-url';

const NOTIFICATION_SOUND_URL = '/audio/notification-pling.wav';
let statusSocketInstance: Socket | null = null;
let notificationAudio: HTMLAudioElement | null = null;
let pendingActiveEnvironment: {
  clientId: string | null;
  agentId: string | null;
  chatSessionId?: string | null;
} | null = null;
let pendingChatSessionRead: { clientId: string; agentId: string; chatSessionId: string } | null = null;
let pendingEnvironmentRead: { clientId: string; agentId: string; chatSessionId?: string } | null = null;

export function getStatusSocketInstance(): Socket | null {
  return statusSocketInstance;
}

/** @internal Test helper — reset module-level pending emit buffers. */
export function resetStatusSocketPendingEmitsForTests(): void {
  pendingActiveEnvironment = null;
  pendingChatSessionRead = null;
  pendingEnvironmentRead = null;
}

function flushPendingStatusEmits(): void {
  if (!statusSocketInstance?.connected) {
    return;
  }

  if (pendingActiveEnvironment) {
    statusSocketInstance.emit(STATUS_SOCKET_EVENTS.setActiveEnvironment, pendingActiveEnvironment);
  }

  if (pendingChatSessionRead) {
    statusSocketInstance.emit(STATUS_SOCKET_EVENTS.markChatSessionRead, pendingChatSessionRead);
  }

  if (pendingEnvironmentRead) {
    statusSocketInstance.emit(STATUS_SOCKET_EVENTS.markEnvironmentRead, pendingEnvironmentRead);
  }
}

function playNotificationSound(): void {
  if (typeof Audio === 'undefined') {
    return;
  }

  if (!notificationAudio) {
    notificationAudio = new Audio(NOTIFICATION_SOUND_URL);
    notificationAudio.volume = 0.5;
  }

  notificationAudio.currentTime = 0;
  void notificationAudio.play().catch(() => undefined);
}

export const connectNotificationsSocket$ = createEffect(
  (
    actions$ = inject(Actions),
    environment = inject<Environment>(ENVIRONMENT),
    oidcAuthService = inject(OidcAuthService),
  ) =>
    actions$.pipe(
      ofType(connectNotificationsSocket),
      switchMap(() => {
        const websocketUrl = resolveStatusWebsocketUrl(environment);

        if (!websocketUrl) {
          return of(connectNotificationsSocketFailure({ error: 'Status WebSocket URL not configured' }));
        }

        if (statusSocketInstance) {
          statusSocketInstance.disconnect();
          statusSocketInstance = null;
        }

        return resolveAuthorizationHeader$(environment.authentication.config, oidcAuthService).pipe(
          switchMap((authHeader) => {
            statusSocketInstance = io(websocketUrl, {
              transports: ['websocket'],
              reconnection: true,
              reconnectionAttempts: 5,
              reconnectionDelay: 1000,
              reconnectionDelayMax: 5000,
              randomizationFactor: 0.5,
              ...(authHeader && { auth: createSocketAuthOption(environment.authentication.config, authHeader) }),
            });

            const connectSuccess$ = fromEvent(statusSocketInstance, 'connect').pipe(
              tap(() => flushPendingStatusEmits()),
              map(() => connectNotificationsSocketSuccess()),
            );
            const connectError$ = fromEvent<Error>(statusSocketInstance, 'connect_error').pipe(
              map((error) => connectNotificationsSocketFailure({ error: error.message || 'Connection error' })),
            );
            const reconnectAttempt$ = merge(
              fromEvent<number>(statusSocketInstance, 'reconnect_attempt'),
              fromEvent<number>(statusSocketInstance, 'reconnecting'),
            ).pipe(map((attempt) => notificationsSocketReconnecting({ attempt })));
            const reconnect$ = fromEvent(statusSocketInstance, 'reconnect').pipe(
              tap(() => flushPendingStatusEmits()),
              map(() => notificationsSocketReconnected()),
            );
            const reconnectError$ = fromEvent<Error>(statusSocketInstance, 'reconnect_error').pipe(
              map((error) => notificationsSocketReconnectError({ error: error.message || 'Reconnection error' })),
            );
            const reconnectFailed$ = fromEvent(statusSocketInstance, 'reconnect_failed').pipe(
              map(() => {
                statusSocketInstance = null;

                return notificationsSocketReconnectFailed({ error: 'Reconnection failed after all attempts' });
              }),
            );
            const snapshot$ = fromEvent<StatusSnapshotPayload>(
              statusSocketInstance,
              STATUS_SOCKET_EVENTS.statusSnapshot,
            ).pipe(map((snapshot) => statusSnapshotReceived({ snapshot })));
            const patch$ = fromEvent<StatusPatchPayload>(statusSocketInstance, STATUS_SOCKET_EVENTS.statusPatch).pipe(
              map((patch) => statusPatchReceived({ patch })),
            );
            const error$ = fromEvent<{ message: string }>(statusSocketInstance, 'error').pipe(
              map((data) => notificationsSocketError({ message: data.message })),
            );

            return merge(
              connectSuccess$,
              connectError$,
              reconnectAttempt$,
              reconnect$,
              reconnectError$,
              reconnectFailed$,
              snapshot$,
              patch$,
              error$,
            );
          }),
        );
      }),
    ),
  { functional: true, dispatch: true },
);

export const disconnectNotificationsSocket$ = createEffect(
  (actions$ = inject(Actions)) =>
    actions$.pipe(
      ofType(disconnectNotificationsSocket),
      tap(() => {
        if (statusSocketInstance) {
          statusSocketInstance.disconnect();
          statusSocketInstance = null;
        }
      }),
      map(() => disconnectNotificationsSocketSuccess()),
    ),
  { functional: true, dispatch: true },
);

export const markEnvironmentRead$ = createEffect(
  (actions$ = inject(Actions)) =>
    actions$.pipe(
      ofType(markEnvironmentRead),
      tap(({ clientId, agentId, chatSessionId }) => {
        pendingEnvironmentRead = { clientId, agentId, chatSessionId };

        if (statusSocketInstance?.connected) {
          statusSocketInstance.emit(STATUS_SOCKET_EVENTS.markEnvironmentRead, pendingEnvironmentRead);
        }
      }),
    ),
  { functional: true, dispatch: false },
);

export const markChatSessionRead$ = createEffect(
  (actions$ = inject(Actions)) =>
    actions$.pipe(
      ofType(markChatSessionRead),
      tap(({ clientId, agentId, chatSessionId }) => {
        pendingChatSessionRead = { clientId, agentId, chatSessionId };

        if (statusSocketInstance?.connected) {
          statusSocketInstance.emit(STATUS_SOCKET_EVENTS.markChatSessionRead, pendingChatSessionRead);
        }
      }),
    ),
  { functional: true, dispatch: false },
);

export const setActiveEnvironment$ = createEffect(
  (actions$ = inject(Actions), store = inject(Store)) =>
    actions$.pipe(
      ofType(setActiveEnvironment),
      tap(({ clientId, agentId, chatSessionId }) => {
        pendingActiveEnvironment = { clientId, agentId, chatSessionId };

        if (statusSocketInstance?.connected) {
          statusSocketInstance.emit(STATUS_SOCKET_EVENTS.setActiveEnvironment, pendingActiveEnvironment);
        }

        store.dispatch(
          setActiveEnvironmentLocal({
            active: clientId && agentId ? { clientId, agentId, chatSessionId: chatSessionId ?? null } : null,
          }),
        );
      }),
    ),
  { functional: true, dispatch: false },
);

/** After snapshot, re-assert active chat + mark-read so reload races cannot drop the cursor. */
export const reassertActiveChatAfterSnapshot$ = createEffect(
  (actions$ = inject(Actions), store = inject(Store)) =>
    actions$.pipe(
      ofType(statusSnapshotReceived),
      withLatestFrom(store.select(selectActiveEnvironment)),
      tap(([, active]) => {
        if (!statusSocketInstance?.connected || !active?.clientId || !active?.agentId) {
          return;
        }

        statusSocketInstance.emit(STATUS_SOCKET_EVENTS.setActiveEnvironment, {
          clientId: active.clientId,
          agentId: active.agentId,
          chatSessionId: active.chatSessionId,
        });

        if (active.chatSessionId) {
          statusSocketInstance.emit(STATUS_SOCKET_EVENTS.markChatSessionRead, {
            clientId: active.clientId,
            agentId: active.agentId,
            chatSessionId: active.chatSessionId,
          });
        }
      }),
    ),
  { functional: true, dispatch: false },
);

/** Environments of a patch that got unread messages and are not the one in view (sound + notification). */
function unreadOutsideActive(patch: StatusPatchPayload, active: ActiveEnvironment | null): EnvironmentStatus[] {
  return (patch.environments ?? []).filter(
    (env) => env.hasUnreadMessages && (!active || active.clientId !== env.clientId || active.agentId !== env.agentId),
  );
}

export const playUnreadNotificationSound$ = createEffect(
  (actions$ = inject(Actions), store = inject(Store)) =>
    actions$.pipe(
      ofType(statusPatchReceived),
      withLatestFrom(store.select(selectActiveEnvironment)),
      filter(([{ patch }, active]) => {
        const changed = patch.environments?.some((e) => e.hasUnreadMessages) ?? false;

        if (!changed || !patch.environments?.length) {
          return false;
        }

        return patch.environments.some((env) => {
          if (!env.hasUnreadMessages) {
            return false;
          }

          if (!active) {
            return true;
          }

          return active.clientId !== env.clientId || active.agentId !== env.agentId;
        });
      }),
      map(() => playUnreadNotificationSound()),
    ),
  { functional: true, dispatch: true },
);

export const playUnreadSoundEffect$ = createEffect(
  (actions$ = inject(Actions)) =>
    actions$.pipe(
      ofType(playUnreadNotificationSound),
      tap(() => playNotificationSound()),
    ),
  { functional: true, dispatch: false },
);

/**
 * Unread messages in an environment that is not in view also become an info entry (toast + notification center)
 * linking to that environment's chat, one per environment (merged while it repeats). The sound stays separate.
 */
export const notifyUnreadMessages$ = createEffect(
  (actions$ = inject(Actions), store = inject(Store), notify = inject(NotifyService)) =>
    actions$.pipe(
      ofType(statusPatchReceived),
      withLatestFrom(store.select(selectActiveEnvironment), store.select(selectAgentsEntities)),
      tap(([{ patch }, active, agentsByClient]) => {
        for (const env of unreadOutsideActive(patch, active)) {
          const name = agentsByClient?.[env.clientId]?.find((agent) => agent.id === env.agentId)?.name?.trim();

          notify.info(
            name
              ? $localize`:@@featureAgentConsoleNotifications-unreadMessageIn:New message in ${name}:name:`
              : $localize`:@@featureAgentConsoleNotifications-unreadMessage:New message in an environment`,
            {
              type: 'agenstra.chat_message.unread',
              link: { commands: ['/clients', env.clientId, 'agents', env.agentId] },
              dedupeKey: `agenstra-unread|${env.clientId}|${env.agentId}`,
              toast: true,
            },
          );
        }
      }),
    ),
  { functional: true, dispatch: false },
);
