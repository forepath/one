import type { PublishedEvent } from './event-delivery.types';
import type {
  InAppNotificationAudience,
  InAppNotificationDraft,
  InAppNotificationEvent,
  InAppNotificationRateLimit,
  InAppNotificationViewer,
} from './in-app-notification.types';

export interface InAppDelivery {
  /** Returns the notice as sent, or `null` when it is invalid or nobody gets it. */
  publish(audience: InAppNotificationAudience, draft: InAppNotificationDraft): InAppNotificationEvent | null;
  /** Like `publish`, but only as often as the limit allows for the key. */
  publishLimited(
    rateKey: string,
    audience: InAppNotificationAudience,
    draft: InAppNotificationDraft,
    limit?: InAppNotificationRateLimit,
  ): InAppNotificationEvent | null;
  /** Marks open notices with the key as resolved. The recovery is only sent when something was open. */
  resolve(
    scopeKey: string,
    resolveKey: string,
    recovery?: { audience: InAppNotificationAudience; draft: InAppNotificationDraft },
  ): Promise<number>;
  /** Checks the connections of a user again, for example after a new role. */
  refreshUser(scopeKey: string, userId: string): void;
}

/** Handshake of a console that wants to receive notices. */
export interface InAppConnection {
  readonly headers: Readonly<Record<string, unknown>>;
  readonly auth: Readonly<Record<string, unknown>>;
  /** Network socket, for a check of the client certificate. */
  readonly transport?: unknown;
}

/** The application decides who may connect and which rooms they are in. It is asked again and again. */
export interface InAppViewers {
  find(connection: InAppConnection): Promise<InAppNotificationViewer | null>;
}

/** What an event means for the consoles. */
export interface InAppNotice {
  /** Only checks the connections of this user again. */
  readonly refreshUserId?: string;
  /** Key of the problem that is over. */
  readonly resolves?: string;
  /** Without it the event only resolves. */
  readonly message?: {
    readonly rooms: string[];
    readonly draft: InAppNotificationDraft;
    readonly limit?: InAppNotificationRateLimit & { readonly key: string };
    /** Sent only when the problem in `resolves` was open. */
    readonly recoveryOnly?: boolean;
  };
}

/** The rules of the application: which event becomes which notice, and for whom. */
export interface InAppNotices {
  find(event: PublishedEvent): Promise<InAppNotice | null>;
}
