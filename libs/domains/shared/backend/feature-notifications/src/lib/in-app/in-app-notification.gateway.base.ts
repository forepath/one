import { type SocketSession, SocketSessions } from '@forepath/shared/backend/util-live';
import { Logger } from '@nestjs/common';
import type { OnGatewayConnection, OnGatewayDisconnect, OnGatewayInit } from '@nestjs/websockets';
import type { Namespace, Server, Socket } from 'socket.io';

import { InAppNotificationBusService } from './in-app-notification-bus.service';
import {
  IN_APP_NOTIFICATION_EVENT,
  IN_APP_NOTIFICATION_REVALIDATE_MS,
  IN_APP_NOTIFICATION_STATE_EVENT,
  IN_APP_NOTIFICATION_STATE_MAX_IDS,
} from './in-app-notification.constants';
import type {
  InAppNotificationBusMessage,
  InAppNotificationEvent,
  InAppNotificationSocketAuthResult,
  InAppNotificationStateChange,
  InAppNotificationViewer,
} from './in-app-notification.types';
import {
  inAppUserRoom,
  normalizeInAppRooms,
  sanitizeInAppNotificationDraft,
  scopedInAppRoom,
} from './in-app-notification.utils';

/** Sockets per user and scope (a user's tabs); the oldest is disconnected beyond it. */
export const IN_APP_MAX_SOCKETS_PER_USER = 20;
/** Bus messages larger than this are dropped (events are small: ids, names, counts). */
const MAX_BUS_EVENT_JSON_LENGTH = 16_384;
/** Event ids remembered per namespace server (several gateway instances / bus subscriptions share one server). */
const EMITTED_ID_MEMORY = 1_000;
const emittedIds = new WeakMap<object, Set<string>>();
/** State messages already relayed per namespace server (the bus hands one parsed object to every subscriber). */
const relayedStates = new WeakMap<object, WeakSet<object>>();

/** `true` the first time a state bus message is relayed on a server; other gateway instances of it skip it. */
function claimState(server: object, message: object): boolean {
  let seen = relayedStates.get(server);

  if (!seen) {
    seen = new WeakSet();
    relayedStates.set(server, seen);
  }

  if (seen.has(message)) {
    return false;
  }

  seen.add(message);

  return true;
}

/** `true` the first time an event id is emitted on a server; later calls (duplicates) return `false`. */
function claimEmit(server: object, id: string): boolean {
  let ids = emittedIds.get(server);

  if (!ids) {
    ids = new Set();
    emittedIds.set(server, ids);
  }

  if (ids.has(id)) {
    return false;
  }

  ids.add(id);

  if (ids.size > EMITTED_ID_MEMORY) {
    const oldest = ids.values().next().value;

    if (oldest !== undefined) {
      ids.delete(oldest);
    }
  }

  return true;
}

const STATE_UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A state change of a known action; `read`, `removed` and `resolved` need at least one notification id (capped). */
function validStateChange(state: InAppNotificationStateChange): boolean {
  if (state.action === 'read_all' || state.action === 'cleared') {
    return true;
  }

  if (state.action !== 'read' && state.action !== 'removed' && state.action !== 'resolved') {
    return false;
  }

  const ids = (state as { ids?: unknown }).ids;

  return (
    Array.isArray(ids) &&
    ids.length > 0 &&
    ids.length <= IN_APP_NOTIFICATION_STATE_MAX_IDS &&
    ids.every((id) => typeof id === 'string' && STATE_UUID_PATTERN.test(id))
  );
}

/**
 * Socket.IO gateway of the in-app notifications (toasts + notification center of the consoles). Products subclass it
 * with `@WebSocketGateway({ namespace, cors })` and implement {@link authenticate}: interactive console sessions only
 * (machine tokens are rejected) and the rooms of the viewer. Rooms are joined on the server side only; the gateway
 * accepts no inbound events. Sessions are re-validated periodically and on `refresh` bus messages (rooms follow
 * preference, role and membership changes; lost access disconnects).
 */
export abstract class InAppNotificationGatewayBase implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect {
  protected readonly logger = new Logger(this.constructor.name);
  private readonly sessions = new SocketSessions<InAppNotificationViewer>({
    name: this.constructor.name,
    authenticate: (socket) => this.authenticate(socket),
    onViewer: (session) => this.syncRooms(session),
    checkEveryMs: IN_APP_NOTIFICATION_REVALIDATE_MS,
    maxPerUser: IN_APP_MAX_SOCKETS_PER_USER,
  });
  /** Scoped room names each socket currently belongs to. */
  private readonly roomsBySocket = new WeakMap<Socket, ReadonlySet<string>>();
  private server: Namespace | Server | null = null;
  private unsubscribe: (() => void) | null = null;

  protected constructor(protected readonly bus: InAppNotificationBusService) {}

  /** Authenticates the handshake: the viewer for interactive sessions of the socket's scope, `null` otherwise. */
  protected abstract authenticate(socket: Socket): Promise<InAppNotificationSocketAuthResult | null>;

  afterInit(server: Namespace | Server): void {
    if (this.server) {
      return;
    }

    this.server = server;

    this.sessions.attach(server);
    this.unsubscribe = this.bus.subscribe((message) => this.onBusMessage(message));
  }

  async handleConnection(socket: Socket): Promise<void> {
    await this.sessions.connect(socket);
  }

  handleDisconnect(socket: Socket): void {
    this.sessions.disconnect(socket);
  }

  /** Stops the bus subscription and the re-validation (tests, shutdown). */
  onModuleDestroy(): void {
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.sessions.stop();
  }

  private onBusMessage(message: InAppNotificationBusMessage): void {
    if (!this.server || !message || typeof message.scopeKey !== 'string' || !message.scopeKey) {
      return;
    }

    if (message.kind === 'event') {
      const event = this.validBusEvent(message.event);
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
      const valid =
        typeof message.userId === 'string' && message.userId.length > 0 && !!state && validStateChange(state);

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

  /** Re-checks the shape of an event from the bus (another process or anyone able to publish on Valkey). */
  private validBusEvent(event: unknown): InAppNotificationEvent | null {
    if (!event || typeof event !== 'object') {
      return null;
    }

    const candidate = event as Partial<InAppNotificationEvent>;

    if (typeof candidate.id !== 'string' || !candidate.id || candidate.id.length > 64) {
      return null;
    }

    let size = 0;

    try {
      size = JSON.stringify(candidate).length;
    } catch {
      return null;
    }

    if (size > MAX_BUS_EVENT_JSON_LENGTH) {
      return null;
    }

    const sanitized = sanitizeInAppNotificationDraft({
      type: candidate.type as string,
      severity: candidate.severity as InAppNotificationEvent['severity'],
      params: candidate.params as Record<string, unknown>,
      source: candidate.source,
      defaultMessage: candidate.defaultMessage,
      occurredAt: candidate.occurredAt,
    });

    // Keep the original id (all receivers of one event share it for deduplication).
    return sanitized ? { ...sanitized, id: candidate.id } : null;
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
