import type { Type } from '@nestjs/common';

import type { EventData } from './contributor-event';

/** An event of the application or of another contributor, as it goes out to webhooks. */
export interface HeardEvent {
  readonly type: string;
  readonly data: EventData;
  /** Whom it belongs to. In applications with tenants this is the tenant. */
  readonly scopeKey: string;
  /** Workspace, in applications that have them. */
  readonly clientId?: string;
}

/** Reacts to an event. It runs in the background, after what caused the event is done. */
export interface EventListener {
  onEvent(event: HeardEvent): Promise<void> | void;
}

export interface ListenDefinition {
  readonly type: string;
  readonly run: Type<EventListener>;
}

/** Declares a reaction to an event: `listens: [listen('subscription.ended', EndedListener)]`. */
export const listen = (type: string, run: Type<EventListener>): ListenDefinition => ({ type, run });
