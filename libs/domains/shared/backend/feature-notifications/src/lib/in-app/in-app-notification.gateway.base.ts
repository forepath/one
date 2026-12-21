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

type InAppSocket = Socket & { data: { inAppNotificationAuth?: InAppNotificationSocketAuthResult } };

interface InAppSession {
  socket: Socket;
  auth: InAppNotificationSocketAuthResult;
  /** Scoped room names the socket currently belongs to. */
  rooms: Set<string>;
  /** Consecutive failed session checks (the session ends after {@link MAX_FAILED_CHECKS}). */
  failedChecks: number;
}

/** Sockets per user and scope (a user's tabs); the oldest is disconnected beyond it. */
export const IN_APP_MAX_SOCKETS_PER_USER = 20;
/** Session checks running at once during the periodic re-validation. */
const REVALIDATE_CONCURRENCY = 10;
/** Failed checks in a row (e.g. database unavailable) after which a session is ended. */
const MAX_FAILED_CHECKS = 3;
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

/** Marks a namespace whose auth middleware is installed (one per namespace, even with several gateway instances). */
const AUTH_MIDDLEWARE_INSTALLED = Symbol('inAppNotificationAuthMiddleware');

/**
 * Socket.IO gateway of the in-app notifications (toasts + notification center of the consoles). Products subclass it
 * with `@WebSocketGateway({ namespace, cors })` and implement {@link authenticate}: interactive console sessions only
 * (machine tokens are rejected) and the rooms of the viewer. Rooms are joined on the server side only; the gateway
 * accepts no inbound events. Sessions are re-validated periodically and on `refresh` bus messages (rooms follow
 * preference, role and membership changes; lost access disconnects).
 */
export abstract class InAppNotificationGatewayBase implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect {
  protected readonly logger = new Logger(this.constructor.name);
  private readonly sessions = new Map<string, InAppSession>();
  private server: Namespace | Server | null = null;
  private unsubscribe: (() => void) | null = null;
  private revalidateTimer: ReturnType<typeof setInterval> | null = null;
  private revalidating = false;

  protected constructor(protected readonly bus: InAppNotificationBusService) {}

  /** Authenticates the handshake: the viewer for interactive sessions of the socket's scope, `null` otherwise. */
  protected abstract authenticate(socket: Socket): Promise<InAppNotificationSocketAuthResult | null>;

  afterInit(server: Namespace | Server): void {
    if (this.server) {
      return;
    }

    this.server = server;

    const marked = server as (Namespace | Server) & { [AUTH_MIDDLEWARE_INSTALLED]?: boolean };

    if (!marked[AUTH_MIDDLEWARE_INSTALLED]) {
      marked[AUTH_MIDDLEWARE_INSTALLED] = true;
      server.use(async (socket, next) => {
        let result: InAppNotificationSocketAuthResult | null = null;

        try {
          result = await this.authenticate(socket);
        } catch (error) {
          this.logger.warn(`In-app notification socket auth failed: ${(error as Error)?.message ?? error}`);
        }

        if (!result) {
          next(new Error('Unauthorized'));

          return;
        }

        (socket as InAppSocket).data = { ...(socket.data ?? {}), inAppNotificationAuth: result };
        next();
      });
    }

    this.unsubscribe = this.bus.subscribe((message) => this.onBusMessage(message));
    this.revalidateTimer = setInterval(() => void this.revalidateAll(), IN_APP_NOTIFICATION_REVALIDATE_MS);
    this.revalidateTimer.unref?.();
  }

  handleConnection(socket: Socket): void {
    const auth = (socket as InAppSocket).data?.inAppNotificationAuth;

    if (!auth) {
      socket.disconnect(true);

      return;
    }

    const session: InAppSession = { socket, auth, rooms: new Set(), failedChecks: 0 };

    this.sessions.set(socket.id, session);
    this.syncRooms(session, auth.viewer);
    this.enforceSocketLimit(auth.viewer);
  }

  handleDisconnect(socket: Socket): void {
    this.sessions.delete(socket.id);
  }

  /** Stops the bus subscription and the re-validation (tests, shutdown). */
  onModuleDestroy(): void {
    this.unsubscribe?.();
    this.unsubscribe = null;

    if (this.revalidateTimer) {
      clearInterval(this.revalidateTimer);
      this.revalidateTimer = null;
    }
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
      for (const session of this.sessions.values()) {
        if (session.auth.viewer.scopeKey === message.scopeKey && session.auth.viewer.userId === message.userId) {
          void this.revalidate(session);
        }
      }
    }
  }

  private async revalidateAll(): Promise<void> {
    if (this.revalidating) {
      return;
    }

    this.revalidating = true;

    try {
      const queue = [...this.sessions.values()];
      const worker = async () => {
        for (let session = queue.shift(); session; session = queue.shift()) {
          await this.revalidate(session);
        }
      };

      await Promise.all(Array.from({ length: Math.min(REVALIDATE_CONCURRENCY, queue.length) }, worker));
    } finally {
      this.revalidating = false;
    }
  }

  private async revalidate(session: InAppSession): Promise<void> {
    let viewer: InAppNotificationViewer | null = null;

    try {
      viewer = await session.auth.revalidate();
    } catch (error) {
      this.logger.warn(`In-app notification session check failed: ${(error as Error)?.message ?? error}`);
      session.failedChecks += 1;

      // A session that cannot be checked repeatedly (e.g. database down) does not keep receiving events.
      if (session.failedChecks >= MAX_FAILED_CHECKS && this.sessions.delete(session.socket.id)) {
        session.socket.disconnect(true);
      }

      return;
    }

    session.failedChecks = 0;

    if (!this.sessions.has(session.socket.id)) {
      return;
    }

    if (!viewer || viewer.userId !== session.auth.viewer.userId || viewer.scopeKey !== session.auth.viewer.scopeKey) {
      this.sessions.delete(session.socket.id);
      session.socket.disconnect(true);

      return;
    }

    session.auth = { ...session.auth, viewer };
    this.syncRooms(session, viewer);
  }

  /** Ends the oldest sockets of a user beyond {@link IN_APP_MAX_SOCKETS_PER_USER} (sessions keep insertion order). */
  private enforceSocketLimit(viewer: InAppNotificationViewer): void {
    const own = [...this.sessions.values()].filter(
      (entry) => entry.auth.viewer.userId === viewer.userId && entry.auth.viewer.scopeKey === viewer.scopeKey,
    );

    for (const entry of own.slice(0, Math.max(0, own.length - IN_APP_MAX_SOCKETS_PER_USER))) {
      this.sessions.delete(entry.socket.id);
      entry.socket.disconnect(true);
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
  private syncRooms(session: InAppSession, viewer: InAppNotificationViewer): void {
    const wanted = new Set(
      [inAppUserRoom(viewer.userId), ...viewer.rooms].map((room) => scopedInAppRoom(viewer.scopeKey, room)),
    );

    for (const room of session.rooms) {
      if (!wanted.has(room)) {
        void session.socket.leave(room);
      }
    }

    for (const room of wanted) {
      if (!session.rooms.has(room)) {
        void session.socket.join(room);
      }
    }

    session.rooms = wanted;
  }
}
