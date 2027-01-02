import {
  type InAppConnection,
  type InAppNotificationBusMessage,
  type InAppNotificationViewer,
  inAppUserRoom,
  type InAppViewers,
  normalizeInAppRooms,
  scopedInAppRoom,
} from '@forepath/notification-delivery-api';
import { LiveConnection } from '@forepath/shared/backend/util-access';
import { SessionGatewayBase, type SocketSession, SocketSessions } from '@forepath/shared/backend/util-live';
import { resolveWebsocketCorsOrigin } from '@forepath/shared/shared/util-network-address';
import { Inject } from '@nestjs/common';
import { type OnGatewayInit, WebSocketGateway } from '@nestjs/websockets';
import type { Namespace, Server, Socket } from 'socket.io';

import {
  IN_APP_MAX_SOCKETS_PER_USER,
  IN_APP_NOTIFICATION_EVENT,
  IN_APP_NOTIFICATION_REVALIDATE_MS,
  IN_APP_NOTIFICATION_STATE_EVENT,
} from '../constants/in-app-notification.constants';
import { NOTIFICATION_DELIVERY_SETTINGS } from '../constants/notification-delivery.settings';
import { IN_APP_VIEWERS } from '../constants/notification-delivery.tokens';
import { InAppNotificationBusService } from '../services/in-app-notification-bus.service';
import { claimEmit, claimState, isStateChange, toSafeEvent } from '../utils/in-app-messages.utils';

/**
 * Notices of the consoles. Only people who are signed in may connect, never access tokens. The application says which
 * rooms they are in. Nothing can be sent to this connection. Access is checked again every minute and when it changes.
 */
@LiveConnection({ access: 'interactive' })
@WebSocketGateway({
  namespace: NOTIFICATION_DELIVERY_SETTINGS.values.socketNamespace,
  cors: { origin: resolveWebsocketCorsOrigin() },
})
export class InAppNotificationsGateway extends SessionGatewayBase<InAppNotificationViewer> implements OnGatewayInit {
  protected readonly sessions = new SocketSessions<InAppNotificationViewer>({
    name: InAppNotificationsGateway.name,
    authenticate: (socket) => this.authenticate(socket),
    onViewer: (session) => this.syncRooms(session),
    checkEveryMs: IN_APP_NOTIFICATION_REVALIDATE_MS,
    maxPerUser: IN_APP_MAX_SOCKETS_PER_USER,
  });
  /** Scoped room names each socket currently belongs to. */
  private readonly roomsBySocket = new WeakMap<Socket, ReadonlySet<string>>();
  private server: Namespace | Server | null = null;
  private unsubscribe: (() => void) | null = null;

  constructor(
    private readonly bus: InAppNotificationBusService,
    @Inject(IN_APP_VIEWERS) private readonly viewers: InAppViewers,
  ) {
    super();
  }

  afterInit(server: Namespace | Server): void {
    if (this.server) {
      return;
    }

    this.server = server;

    this.sessions.attach(server);
    this.unsubscribe = this.bus.subscribe((message) => this.onBusMessage(message));
  }

  /** Stops the bus subscription and the re-validation (tests, shutdown). */
  onModuleDestroy(): void {
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.sessions.stop();
  }

  private async authenticate(
    socket: Socket,
  ): Promise<{ viewer: InAppNotificationViewer; revalidate: () => Promise<InAppNotificationViewer | null> } | null> {
    const connection: InAppConnection = {
      headers: socket.handshake?.headers ?? {},
      auth: socket.handshake?.auth ?? {},
      transport: socket.request?.socket,
    };
    const revalidate = async (): Promise<InAppNotificationViewer | null> => await this.viewers.find(connection);
    const viewer = await revalidate();

    return viewer ? { viewer, revalidate } : null;
  }

  private onBusMessage(message: InAppNotificationBusMessage): void {
    if (!this.server || !message || typeof message.scopeKey !== 'string' || !message.scopeKey) {
      return;
    }

    if (message.kind === 'event') {
      const event = toSafeEvent(message.event);
      const rawRooms = Array.isArray(message.rooms) ? message.rooms : [];
      const valid = rawRooms.filter((room): room is string => typeof room === 'string' && room.length > 0);

      if (!event || valid.length === 0 || !claimEmit(this.server, event.id)) {
        return;
      }

      const rooms = normalizeInAppRooms(valid).map((room) => scopedInAppRoom(message.scopeKey, room));

      // One emit per socket even when it is in several of the rooms.
      this.server.to(rooms).emit(IN_APP_NOTIFICATION_EVENT, event);

      return;
    }

    if (message.kind === 'state') {
      const state = message.state;
      const valid = typeof message.userId === 'string' && message.userId.length > 0 && !!state && isStateChange(state);

      if (valid && claimState(this.server, message)) {
        // Only the user's own sockets (all tabs and devices) follow the change.
        this.server
          .to(scopedInAppRoom(message.scopeKey, inAppUserRoom(message.userId as string)))
          .emit(IN_APP_NOTIFICATION_STATE_EVENT, state);
      }

      return;
    }

    if (message.kind === 'refresh' && typeof message.userId === 'string' && message.userId) {
      void this.sessions.recheck(message.scopeKey, message.userId);
    }
  }

  /** Joins the viewer's rooms (always including the own user room) and leaves rooms it lost. */
  private syncRooms({ socket, viewer }: SocketSession<InAppNotificationViewer>): void {
    const current = this.roomsBySocket.get(socket) ?? new Set<string>();
    const wanted = new Set(
      [inAppUserRoom(viewer.userId), ...viewer.rooms].map((room) => scopedInAppRoom(viewer.scopeKey, room)),
    );

    for (const room of current) {
      if (!wanted.has(room)) {
        void socket.leave(room);
      }
    }

    for (const room of wanted) {
      if (!current.has(room)) {
        void socket.join(room);
      }
    }

    this.roomsBySocket.set(socket, wanted);
  }
}
