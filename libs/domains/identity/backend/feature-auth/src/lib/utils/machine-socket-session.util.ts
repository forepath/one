import {
  isMachineSocketUser,
  isSocketEventPermitted,
  socketScopeDeniedMessage,
  type SocketEventScopes,
  type SocketUserInfo,
} from '@forepath/identity/backend';

/** Default interval of the live session re-check of machine sockets. */
export const MACHINE_SOCKET_REVALIDATE_DEFAULT_MS = 60_000;

const MACHINE_SOCKET_REVALIDATE_MIN_MS = 5_000;

/** Message sent before a machine socket is closed because its token / session is no longer valid. */
export const MACHINE_SOCKET_SESSION_INVALID_MESSAGE = 'Session is no longer valid.';

/** Minimal Socket.IO server-side socket shape (keeps feature-auth free of a socket.io dependency). */
export interface MachineSessionSocket {
  id: string;
  use(fn: (packet: unknown[], next: (err?: Error) => void) => void): unknown;
  on(event: 'disconnect', listener: () => void): unknown;
  emit(event: string, ...args: unknown[]): unknown;
  disconnect(close?: boolean): unknown;
}

export interface MachineSocketSessionOptions {
  /** Inbound events machine sockets may send, with their required scopes (unlisted → rejected). */
  inboundEvents: SocketEventScopes;
  /** Re-runs the handshake authentication (live PAT / app session, user, websocket scope). */
  revalidate: () => Promise<SocketUserInfo | null>;
  /** Periodic re-check interval; defaults to `SOCKET_MACHINE_SESSION_REVALIDATE_MS` or 60s. */
  revalidateIntervalMs?: number;
  logger?: { warn(message: string): void };
}

/**
 * Live session checks of interactive sockets, registered by `SocketAuthService` for the user info it returns.
 * Kept outside `SocketUserInfo` so the (serializable) socket data never carries functions.
 */
const interactiveSessionChecks = new WeakMap<SocketUserInfo, () => Promise<boolean>>();

/**
 * Registers the periodic re-check of an interactive socket (`users` / `saml` session JWT): user still exists and is
 * not locked, token version unchanged, `jti` not revoked and the `sid` session not revoked. It runs independently of
 * the access token's own expiry (sockets authenticate at the handshake; clients reconnect with a fresh token).
 */
export function registerInteractiveSocketSessionCheck(
  userInfo: SocketUserInfo,
  check: () => Promise<boolean>,
): SocketUserInfo {
  interactiveSessionChecks.set(userInfo, check);

  return userInfo;
}

export function resolveMachineSocketRevalidateIntervalMs(): number {
  const raw = parseInt(process.env.SOCKET_MACHINE_SESSION_REVALIDATE_MS || '', 10);

  if (Number.isNaN(raw)) {
    return MACHINE_SOCKET_REVALIDATE_DEFAULT_MS;
  }

  return Math.max(MACHINE_SOCKET_REVALIDATE_MIN_MS, raw);
}

function sameScopes(a: readonly string[] | undefined, b: readonly string[] | undefined): boolean {
  const left = new Set(a ?? []);
  const right = new Set(b ?? []);

  return left.size === right.size && [...left].every((scope) => right.has(scope));
}

/**
 * Enforce machine-token (PAT / app access token) rules on an authenticated socket. Interactive sockets get the
 * periodic session re-check registered with {@link registerInteractiveSocketSessionCheck}; API-key / certificate
 * sockets are left alone. HTTP checks the token on every request, so machine sockets get the same guarantees:
 *
 * - every inbound event must be permitted by `inboundEvents` (rejected events never reach a handler)
 * - every inbound event re-validates the session first (revoked PAT / app grant, scope change, lock, demotion)
 * - listen-only sockets are re-validated periodically and closed when the session ends or the JWT expires
 *
 * Inbound events are dispatched in arrival order.
 */
export function attachMachineSocketSession(
  socket: MachineSessionSocket,
  userInfo: SocketUserInfo,
  options: MachineSocketSessionOptions,
): void {
  if (!isMachineSocketUser(userInfo)) {
    attachInteractiveSocketSession(socket, userInfo, options);

    return;
  }

  const intervalMs = options.revalidateIntervalMs ?? resolveMachineSocketRevalidateIntervalMs();
  let closed = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let queue: Promise<void> = Promise.resolve();
  const clearTimer = () => {
    if (timer) {
      clearTimeout(timer);
      timer = undefined;
    }
  };
  const terminate = (reason: string) => {
    if (closed) {
      return;
    }

    closed = true;
    clearTimer();
    options.logger?.warn(`Closing machine socket ${socket.id}: ${reason}`);

    try {
      socket.emit('error', { message: MACHINE_SOCKET_SESSION_INVALID_MESSAGE });
    } finally {
      socket.disconnect(true);
    }
  };
  const isExpired = () => typeof userInfo.exp === 'number' && userInfo.exp * 1000 <= Date.now();
  /** Live check; closes the socket and returns false when the session is gone or its scopes changed. */
  const checkSession = async (): Promise<boolean> => {
    if (closed) {
      return false;
    }

    if (isExpired()) {
      terminate('token expired');

      return false;
    }

    let fresh: SocketUserInfo | null = null;

    try {
      fresh = await options.revalidate();
    } catch {
      fresh = null;
    }

    if (!fresh || fresh.userId !== userInfo.userId || !sameScopes(fresh.scopes, userInfo.scopes)) {
      terminate('session no longer valid');

      return false;
    }

    return !closed;
  };
  const schedule = () => {
    if (closed) {
      return;
    }

    const untilExpiryMs = typeof userInfo.exp === 'number' ? userInfo.exp * 1000 - Date.now() : Infinity;
    const delay = Math.max(0, Math.min(intervalMs, untilExpiryMs));

    timer = setTimeout(() => {
      timer = undefined;
      void checkSession().then((ok) => {
        if (ok) {
          schedule();
        }
      });
    }, delay);
    (timer as { unref?: () => void }).unref?.();
  };

  socket.use((packet, next) => {
    const event = typeof packet[0] === 'string' ? packet[0] : '';

    queue = queue
      .then(async () => {
        if (closed) {
          return;
        }

        if (!isSocketEventPermitted(userInfo, event, options.inboundEvents)) {
          socket.emit('error', { message: socketScopeDeniedMessage(event) });

          return;
        }

        if (await checkSession()) {
          next();
        }
      })
      .catch(() => undefined);
  });

  socket.on('disconnect', () => {
    closed = true;
    clearTimer();
  });

  schedule();
}

/**
 * Interactive sockets: periodic re-check (same interval as machine sockets) of the session registered by
 * `SocketAuthService`; the socket is closed when the user is locked or deleted, the token version changed, the token
 * was revoked or the refresh session ended (logout, logout everywhere, password change, reuse detection).
 * The access token's `exp` is deliberately not enforced here: a socket authenticates once at the handshake and the
 * consoles reconnect with a fresh token, so closing sockets every 15 minutes would only cause reconnect churn.
 */
function attachInteractiveSocketSession(
  socket: MachineSessionSocket,
  userInfo: SocketUserInfo,
  options: MachineSocketSessionOptions,
): void {
  const check = interactiveSessionChecks.get(userInfo);

  if (!check || userInfo.isApiKeyAuth) {
    return;
  }

  const intervalMs = options.revalidateIntervalMs ?? resolveMachineSocketRevalidateIntervalMs();
  let closed = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const terminate = () => {
    if (closed) {
      return;
    }

    closed = true;
    options.logger?.warn(`Closing socket ${socket.id}: session no longer valid`);

    try {
      socket.emit('error', { message: MACHINE_SOCKET_SESSION_INVALID_MESSAGE });
    } finally {
      socket.disconnect(true);
    }
  };
  const schedule = () => {
    if (closed) {
      return;
    }

    timer = setTimeout(() => {
      timer = undefined;
      // A failing lookup (database unavailable) is not a verdict on the session: keep the socket, retry next time.
      void check()
        .catch(() => true)
        .then((valid) => {
          if (closed) {
            return;
          }

          if (!valid) {
            terminate();

            return;
          }

          schedule();
        });
    }, intervalMs);
    (timer as { unref?: () => void }).unref?.();
  };

  socket.on('disconnect', () => {
    closed = true;

    if (timer) {
      clearTimeout(timer);
      timer = undefined;
    }
  });

  schedule();
}
