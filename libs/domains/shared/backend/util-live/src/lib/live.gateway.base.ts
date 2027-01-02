import { Logger, type OnModuleDestroy } from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  type OnGatewayConnection,
  type OnGatewayDisconnect,
  type OnGatewayInit,
  SubscribeMessage,
} from '@nestjs/websockets';
import type { Namespace, Server, Socket } from 'socket.io';

import { LiveBusService } from './live-bus.service';
import { deliver, type LiveWatcher } from './live-delivery';
import { LiveRegistry } from './live-registry.service';
import { LIVE_CHANGED_EVENT, LIVE_MAX_WATCHES, LIVE_WATCH_MESSAGE } from './live.constants';
import type { LiveBusMessage, LiveModuleOptions, LiveViewer, LiveWatch } from './live.types';
import { type SocketSession, SocketSessions, type SocketSignIn } from './socket-sessions';

/** Areas that the console may watch now. It loads the others itself from time to time. */
export interface LiveWatchResult {
  readonly areas: readonly string[];
}

function readWatches(body: unknown): LiveWatch[] {
  const watches = (body as { watches?: unknown } | undefined)?.watches;

  if (!Array.isArray(watches)) return [];

  return watches
    .slice(0, LIVE_MAX_WATCHES)
    .flatMap((watch: Partial<LiveWatch> | null) =>
      typeof watch?.area === 'string'
        ? [{ area: watch.area, ...(typeof watch.id === 'string' && watch.id ? { id: watch.id } : {}) }]
        : [],
    );
}

/**
 * One connection per browser tab for all live areas. Each product adds the namespace and its sign-in. The console says
 * what its open page shows and then gets a notice for every change that the person may read.
 */
export abstract class LiveGatewayBase
  implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect, OnModuleDestroy
{
  private readonly logger = new Logger(LiveGatewayBase.name);
  private readonly sessions = new SocketSessions<LiveViewer>({
    name: 'LiveGateway',
    authenticate: (socket) => this.authenticate(socket),
    onViewer: (session) => this.applyWatches(session),
  });
  private readonly requested = new WeakMap<Socket, readonly LiveWatch[]>();
  private readonly watchers = new WeakMap<Socket, LiveWatcher>();
  private unsubscribe: (() => void) | null = null;

  protected constructor(
    private readonly bus: LiveBusService,
    private readonly registry: LiveRegistry,
    private readonly options: LiveModuleOptions,
  ) {}

  /** Who is connecting? Returns `null` for everyone without a valid session. */
  protected abstract authenticate(socket: Socket): Promise<SocketSignIn<LiveViewer> | null>;

  afterInit(server: Namespace | Server): void {
    this.sessions.attach(server);
    this.unsubscribe ??= this.bus.subscribe((message) => {
      this.receive(message).catch((error: Error) => this.logger.warn(`Notices were not sent: ${error.message}`));
    });
  }

  async handleConnection(socket: Socket): Promise<void> {
    await this.sessions.connect(socket);
  }

  handleDisconnect(socket: Socket): void {
    this.sessions.disconnect(socket);
  }

  onModuleDestroy(): void {
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.sessions.stop();
  }

  /** Replaces what the tab watches. Areas without a right are left out, so they never send anything. */
  @SubscribeMessage(LIVE_WATCH_MESSAGE)
  async watch(@ConnectedSocket() socket: Socket, @MessageBody() body: unknown): Promise<LiveWatchResult> {
    const session = this.sessions.find(socket);

    if (!session) return { areas: [] };

    this.requested.set(socket, readWatches(body));
    await this.applyWatches(session);

    return { areas: [...new Set(this.watchers.get(socket)?.watches.map(({ area }) => area))] };
  }

  private async applyWatches({ socket, viewer }: SocketSession<LiveViewer>): Promise<void> {
    const requested = this.requested.get(socket) ?? [];
    const readsAll = new Set<string>();
    const allowed = new Set<string>();

    for (const area of new Set(requested.map((watch) => watch.area))) {
      const registered = this.registry.find(area);

      if (!registered || !viewer.hasScope(registered.definition.scope)) continue;

      allowed.add(area);

      if (await this.options.runInScope(viewer.scopeKey, async () => registered.access.canReadAll(viewer))) {
        readsAll.add(area);
      }
    }

    this.watchers.set(socket, { viewer, readsAll, watches: requested.filter(({ area }) => allowed.has(area)) });
  }

  private async receive(message: LiveBusMessage): Promise<void> {
    if (message.kind === 'recheck') {
      await this.sessions.recheck(message.scopeKey, message.userId);

      return;
    }

    const sockets = new Map<LiveWatcher, Socket>();

    for (const { socket } of this.sessions.ofScope(message.scopeKey)) {
      const watcher = this.watchers.get(socket);

      if (watcher) sockets.set(watcher, socket);
    }

    if (sockets.size === 0) return;

    const notices = await this.options.runInScope(message.scopeKey, () =>
      deliver(message.changes, [...sockets.keys()], (area) => this.registry.find(area)),
    );

    notices.forEach((ofWatcher, watcher) => sockets.get(watcher)?.emit(LIVE_CHANGED_EVENT, { changes: ofWatcher }));
  }
}
