import { DOCUMENT } from '@angular/common';
import { inject, Injectable, type OnDestroy, signal } from '@angular/core';
import { Observable, take } from 'rxjs';
import { io, type Socket } from 'socket.io-client';

import { LIVE_ENVIRONMENT } from './live.tokens';
import type { LiveNotice, LiveReason, LiveUpdate, LiveWatch } from './live.types';

const WATCH_MESSAGE = 'watch';
const CHANGED_EVENT = 'changed';
/** Several notices shortly after each other cause one reload. */
const COLLECT_MS = 150;
/** After a restart of the server not all consoles should load in the same moment. */
const SPREAD_MS = 1_000;
const FALLBACK_MS = 60_000;
/** The server ends a connection if the session is over. One new try shows whether there is a new session. */
const RETRY_MS = 5_000;
/** Between two pages nothing is watched for a moment. The connection stays open for the next one. */
const LINGER_MS = 3_000;

interface Watcher {
  readonly watches: readonly LiveWatch[];
  readonly next: (update: LiveUpdate) => void;
  waiting?: { reason: LiveReason; notices: LiveNotice[] };
  timer?: ReturnType<typeof setTimeout>;
}

/**
 * One connection per tab for everything that the open page shows. It starts with the first page that watches something
 * and ends with the last. A hidden tab collects and loads once when it is visible again.
 */
@Injectable({ providedIn: 'root' })
export class LiveConnection implements OnDestroy {
  private readonly environment = inject(LIVE_ENVIRONMENT, { optional: true });
  private readonly document = inject(DOCUMENT);
  private readonly watchers = new Set<Watcher>();
  private readonly connectionState = signal<'connecting' | 'live' | 'off'>('off');
  private socket: Socket | null = null;
  private wasConnected = false;
  private announced = '';
  private fallback: ReturnType<typeof setInterval> | null = null;
  private retry: ReturnType<typeof setTimeout> | null = null;
  private linger: ReturnType<typeof setTimeout> | null = null;

  readonly state = this.connectionState.asReadonly();

  private readonly onVisibilityChange = (): void => {
    if (!this.document.hidden) this.watchers.forEach((watcher) => this.schedule(watcher, 0));
  };

  /** Says when the page should load again. The connection only carries notices, the contents come from the API. */
  watch(...watches: readonly LiveWatch[]): Observable<LiveUpdate> {
    return new Observable((subscriber) => {
      const watcher: Watcher = { watches, next: (update) => subscriber.next(update) };

      this.watchers.add(watcher);

      if (this.linger) clearTimeout(this.linger);

      this.linger = null;

      if (this.fallback) this.announce();
      else this.start();

      return () => {
        clearTimeout(watcher.timer);
        this.watchers.delete(watcher);

        if (this.watchers.size === 0) this.linger = setTimeout(() => this.stop(), LINGER_MS);
        else this.announce();
      };
    });
  }

  ngOnDestroy(): void {
    this.stop();
  }

  private start(): void {
    this.document.addEventListener('visibilitychange', this.onVisibilityChange);
    this.fallback = setInterval(() => {
      if (this.connectionState() !== 'live') this.collectForAll('interval');
    }, FALLBACK_MS);

    if (!this.environment?.url) return;

    this.connectionState.set('connecting');

    const socket = io(this.environment.url, {
      transports: ['websocket'],
      reconnectionDelay: 1_000,
      reconnectionDelayMax: 30_000,
      extraHeaders: this.environment.headers,
      auth: (callback: (data: Record<string, unknown>) => void) => this.signIn(callback),
    });

    this.socket = socket;
    socket.on('connect', () => this.connected());
    socket.on(CHANGED_EVENT, ({ changes }: { changes: LiveNotice[] }) => this.receive(changes));
    socket.on('connect_error', () => this.connectionState.set('off'));
    socket.on('disconnect', (reason) => {
      this.connectionState.set('off');

      if (reason === 'io server disconnect') this.retry = setTimeout(() => socket.connect(), RETRY_MS);
    });
  }

  private stop(): void {
    this.document.removeEventListener('visibilitychange', this.onVisibilityChange);

    if (this.fallback) clearInterval(this.fallback);

    if (this.retry) clearTimeout(this.retry);

    if (this.linger) clearTimeout(this.linger);

    this.fallback = null;

    this.socket?.removeAllListeners();
    this.socket?.disconnect();
    this.socket = null;
    this.wasConnected = false;
    this.announced = '';
    this.connectionState.set('off');
  }

  private signIn(callback: (data: Record<string, unknown>) => void): void {
    const extra = this.environment?.authExtra ?? {};

    this.environment
      ?.resolveAuth()
      .pipe(take(1))
      .subscribe({
        next: (auth) => {
          if (typeof auth === 'function') auth((data) => callback({ ...data, ...extra }));
          else callback({ ...auth, ...extra });
        },
        error: () => callback({ ...extra }),
      });
  }

  private connected(): void {
    this.connectionState.set('live');
    this.announced = '';
    this.announce();

    if (this.wasConnected) this.collectForAll('resumed', Math.random() * SPREAD_MS);

    this.wasConnected = true;
  }

  /** The server always gets the complete list, so it cannot get out of step with the page. */
  private announce(): void {
    const byKey = new Map<string, LiveWatch>();

    for (const { watches } of this.watchers) {
      for (const watch of watches) byKey.set(`${watch.area}:${watch.id ?? ''}`, watch);
    }

    const key = [...byKey.keys()].sort().join('|');

    if (!this.socket?.connected || key === this.announced) return;

    this.announced = key;
    this.socket.emit(WATCH_MESSAGE, { watches: [...byKey.values()] });
  }

  private receive(changes: readonly LiveNotice[]): void {
    for (const watcher of this.watchers) {
      const own = changes.filter(({ area, id }) =>
        watcher.watches.some((watch) => watch.area === area && (!watch.id || !id || watch.id === id)),
      );

      if (own.length > 0) this.collect(watcher, 'changes', own, COLLECT_MS);
    }
  }

  private collectForAll(reason: LiveReason, delay = 0): void {
    this.watchers.forEach((watcher) => this.collect(watcher, reason, [], delay));
  }

  private collect(watcher: Watcher, reason: LiveReason, notices: readonly LiveNotice[], delay: number): void {
    const { waiting } = watcher;

    // A missed time weighs more than single notices: everything has to load again
    watcher.waiting = {
      reason: waiting && waiting.reason !== 'changes' ? waiting.reason : reason,
      notices: [...(waiting?.notices ?? []), ...notices],
    };
    this.schedule(watcher, delay);
  }

  private schedule(watcher: Watcher, delay: number): void {
    if (!watcher.waiting || watcher.timer !== undefined || this.document.hidden) return;

    watcher.timer = setTimeout(() => {
      const update = watcher.waiting;

      watcher.timer = undefined;

      if (!update || this.document.hidden) return;

      watcher.waiting = undefined;
      watcher.next(update);
    }, delay);
  }
}
