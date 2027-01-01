import { InjectionToken } from '@angular/core';
import type { Observable } from 'rxjs';

export type LiveAction = 'created' | 'updated' | 'deleted';

/** Something has changed on the server. Without an id, several entries or unknown ones have changed. */
export interface LiveNotice {
  readonly area: string;
  readonly id?: string;
  readonly action: LiveAction;
}

export interface LiveWatch {
  readonly area: string;
  /** Only this entry, for example on its own page. */
  readonly id?: string;
}

/**
 * Why a page should load again:
 * - `changes`: the server said so
 * - `resumed`: the connection was away and may have missed something
 * - `interval`: there is no live connection, so the page asks from time to time
 */
export type LiveReason = 'changes' | 'resumed' | 'interval';

export interface LiveUpdate {
  readonly reason: LiveReason;
  readonly notices: readonly LiveNotice[];
}

/** `off` means that the page loads from time to time instead. */
export type LiveState = 'connecting' | 'live' | 'off';

export type LiveAuth = Record<string, unknown> | ((callback: (data: Record<string, unknown>) => void) => void);

/** Provided by each console. */
export interface LiveEnvironment {
  /** Socket.IO address with the namespace, for example `http://localhost:3100/socket/live`. */
  readonly url: string;
  readonly headers?: Record<string, string>;
  /** Added to the sign-in, for example the tenant. */
  readonly authExtra?: Record<string, string>;
  /** Asked before every connection, so that it always carries the current session. `null` means signed out. */
  readonly resolveAuth: () => Observable<LiveAuth | null>;
}

export const LIVE_ENVIRONMENT = new InjectionToken<LiveEnvironment>('LiveEnvironment');
