import { Logger } from '@nestjs/common';
import type { Namespace, Server, Socket } from 'socket.io';

export interface SocketIdentity {
  readonly userId: string;
  readonly scopeKey: string;
}

export interface SocketSignIn<T extends SocketIdentity> {
  readonly viewer: T;
  /** Runs the same checks again: sign-out, lock, role. `null` ends the connection. */
  readonly revalidate: () => Promise<T | null>;
}

export interface SocketSession<T extends SocketIdentity> {
  readonly socket: Socket;
  viewer: T;
  readonly revalidate: SocketSignIn<T>['revalidate'];
  failedChecks: number;
}

export interface SocketSessionsOptions<T extends SocketIdentity> {
  readonly name: string;
  readonly authenticate: (socket: Socket) => Promise<SocketSignIn<T> | null>;
  /** Called after connecting and after every check, because roles and rights may have changed. */
  readonly onViewer: (session: SocketSession<T>) => void | Promise<void>;
  readonly checkEveryMs?: number;
  /** Connections of one person, that is their open tabs. The oldest is closed beyond it. */
  readonly maxPerUser?: number;
}

const CHECKS_AT_ONCE = 10;
/** Checks that fail in a row, for example without the database, end the connection. */
const MAX_FAILED_CHECKS = 3;
const SIGN_IN = Symbol('socketSignIn');
/** Nest may create a gateway several times for the same namespace. It still asks for the sign-in once. */
const withSignIn = new WeakSet<object>();

type SignedInSocket = Socket & { data: Record<symbol, unknown> };

/**
 * The connections of a namespace: nobody gets in without signing in, and whoever loses the right is disconnected, at
 * the latest with the next check.
 */
export class SocketSessions<T extends SocketIdentity> {
  private readonly logger: Logger;
  private readonly sessions = new Map<string, SocketSession<T>>();
  private timer: ReturnType<typeof setInterval> | null = null;
  private checking = false;

  constructor(private readonly options: SocketSessionsOptions<T>) {
    this.logger = new Logger(options.name);
  }

  attach(server: Namespace | Server): void {
    if (this.timer) return;

    if (!withSignIn.has(server)) {
      withSignIn.add(server);
      server.use(async (socket, next) => {
        next((await this.signIn(socket)) ? undefined : new Error('Unauthorized'));
      });
    }

    this.timer = setInterval(() => void this.checkAll(), this.options.checkEveryMs ?? 30_000);
    this.timer.unref?.();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);

    this.timer = null;
  }

  async connect(socket: Socket): Promise<SocketSession<T> | null> {
    const signIn = (socket as SignedInSocket).data?.[SIGN_IN] as SocketSignIn<T> | undefined;

    if (!signIn) {
      socket.disconnect(true);

      return null;
    }

    const session: SocketSession<T> = { socket, ...signIn, failedChecks: 0 };

    this.sessions.set(socket.id, session);
    this.closeOldest(session.viewer);
    await this.options.onViewer(session);

    return session;
  }

  disconnect(socket: Socket): void {
    this.sessions.delete(socket.id);
  }

  find(socket: Socket): SocketSession<T> | undefined {
    return this.sessions.get(socket.id);
  }

  ofScope(scopeKey: string): SocketSession<T>[] {
    return [...this.sessions.values()].filter(({ viewer }) => viewer.scopeKey === scopeKey);
  }

  async recheck(scopeKey: string, userId: string): Promise<void> {
    await Promise.all(
      this.ofScope(scopeKey)
        .filter(({ viewer }) => viewer.userId === userId)
        .map((session) => this.check(session)),
    );
  }

  async checkAll(): Promise<void> {
    if (this.checking) return;

    this.checking = true;

    try {
      const waiting = [...this.sessions.values()];

      while (waiting.length > 0) {
        await Promise.all(waiting.splice(0, CHECKS_AT_ONCE).map((session) => this.check(session)));
      }
    } finally {
      this.checking = false;
    }
  }

  private async signIn(socket: Socket): Promise<boolean> {
    try {
      const signIn = await this.options.authenticate(socket);

      if (!signIn) return false;

      (socket as SignedInSocket).data = { ...(socket.data ?? {}), [SIGN_IN]: signIn };

      return true;
    } catch (error) {
      this.logger.warn(`Sign-in failed: ${(error as Error)?.message ?? error}`);

      return false;
    }
  }

  private async check(session: SocketSession<T>): Promise<void> {
    let viewer: T | null;

    try {
      viewer = await session.revalidate();
    } catch (error) {
      this.logger.warn(`Check of a connection failed: ${(error as Error)?.message ?? error}`);
      session.failedChecks += 1;

      if (session.failedChecks >= MAX_FAILED_CHECKS) this.close(session);

      return;
    }

    session.failedChecks = 0;

    if (!this.sessions.has(session.socket.id)) return;

    if (!viewer || viewer.userId !== session.viewer.userId || viewer.scopeKey !== session.viewer.scopeKey) {
      this.close(session);

      return;
    }

    session.viewer = viewer;
    await this.options.onViewer(session);
  }

  private closeOldest({ scopeKey, userId }: T): void {
    const own = this.ofScope(scopeKey).filter(({ viewer }) => viewer.userId === userId);

    own.slice(0, Math.max(0, own.length - (this.options.maxPerUser ?? 20))).forEach((session) => this.close(session));
  }

  private close({ socket }: SocketSession<T>): void {
    this.sessions.delete(socket.id);
    socket.disconnect(true);
  }
}
