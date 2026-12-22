/** Severity of an in-app notification (toast colour, notification center icon, OS notification threshold). */
export type InAppNotificationSeverity = 'success' | 'info' | 'warning' | 'danger';

export const IN_APP_NOTIFICATION_SEVERITIES: readonly InAppNotificationSeverity[] = [
  'success',
  'info',
  'warning',
  'danger',
];

/** Primitive parameter value (rendered as text by the console presenters, never as HTML). */
export type InAppNotificationParamValue = string | number | boolean | null;

/** Plain-text fallback message per language (modules without a console presenter). */
export interface InAppNotificationDefaultMessage {
  en?: string;
  de?: string;
}

/**
 * One event pushed to the consoles (`notification` on the in-app socket). Ids, names and counts only: never secrets,
 * logs, scan output or provider error texts. The console renders title and message from `type` + `params` with its
 * presenters; `defaultMessage` is the fallback for types without a presenter (e.g. notices of external modules).
 */
export interface InAppNotificationEvent {
  /** Unique event id (dedupes the same event received by several tabs / OS notifications). */
  id: string;
  /** Event type, e.g. `antivirus_threat.detected` or `addon.notice`. */
  type: string;
  severity: InAppNotificationSeverity;
  /** ISO timestamp. */
  occurredAt: string;
  params: Record<string, InAppNotificationParamValue>;
  /** Origin of the event: `platform` for core events, the module key for module notices. */
  source: string;
  defaultMessage?: InAppNotificationDefaultMessage;
  /** Problem events: key that a later resolution refers to (`<code>:<target>`, see `InAppNotificationRelayService.resolve`). */
  resolveKey?: string;
}

/** Input of {@link InAppNotificationRelayService.publish}. */
export interface InAppNotificationDraft {
  type: string;
  severity: InAppNotificationSeverity;
  params?: Record<string, unknown>;
  source?: string;
  defaultMessage?: InAppNotificationDefaultMessage;
  /** Defaults to now. */
  occurredAt?: Date | string;
  /** Problem events: key of the condition, resolved later with `relay.resolve(scopeKey, resolveKey)`. */
  resolveKey?: string;
}

/**
 * Recipients of an event inside one scope (tenant / instance). Rooms are product-defined names (see
 * {@link inAppUserRoom}); the gateway joins sockets to them on the server side only.
 */
export interface InAppNotificationAudience {
  scopeKey: string;
  rooms: string[];
}

/**
 * A change of a user's stored notifications, pushed to all the user's sockets (`notificationState`): other tabs and
 * devices follow read / remove / clear at once.
 */
export type InAppNotificationStateChange =
  | { action: 'read'; ids: string[] }
  | { action: 'read_all' }
  | { action: 'removed'; ids: string[] }
  | { action: 'cleared' }
  | { action: 'resolved'; ids: string[] };

/** Bus message between processes (queue workers publish, API processes with sockets deliver). */
export interface InAppNotificationBusMessage {
  kind: 'event' | 'refresh' | 'state';
  scopeKey: string;
  /** `event`: the target rooms. */
  rooms?: string[];
  event?: InAppNotificationEvent;
  /** `refresh`: recompute the rooms of this user's sockets (preference or membership change); `state`: the user. */
  userId?: string;
  /** `state`: the change of the user's stored notifications. */
  state?: InAppNotificationStateChange;
}

/** A stored notification as returned to its recipient (the event plus the read state). */
export interface InAppNotificationItem extends InAppNotificationEvent {
  /** ISO timestamp, `null` while unread. */
  readAt: string | null;
  /** ISO timestamp when the condition cleared (problem events with a resolve key), `null` while open. */
  resolvedAt: string | null;
}

/** One page of a user's stored notifications, newest first. */
export interface InAppNotificationPage {
  items: InAppNotificationItem[];
  unreadCount: number;
  /** Pass as `before` for the next page; `null` on the last page. */
  nextBefore: string | null;
}

/**
 * Resolves the users behind rooms of a scope (product-specific: profile owners, staff with customer events, members
 * of a workspace). Used when an event is stored, so every recipient gets a copy with its own read state.
 */
export interface InAppNotificationRecipientResolver {
  resolveUserIds(scopeKey: string, rooms: readonly string[]): Promise<string[]>;
}

/** Result of a product's socket authentication. */
export interface InAppNotificationViewer {
  userId: string;
  scopeKey: string;
  /** Rooms (without scope prefix) the socket belongs to. */
  rooms: string[];
}

/** Re-runs the handshake checks; `null` ends the session. */
export type InAppNotificationSessionRevalidator = () => Promise<InAppNotificationViewer | null>;

export interface InAppNotificationSocketAuthResult {
  viewer: InAppNotificationViewer;
  revalidate: InAppNotificationSessionRevalidator;
}

/** Options of `InAppNotificationsModule.register`. */
export interface InAppNotificationsModuleOptions {
  /** Application id (`decabill`, `agenstra`); namespaces the bus channel. */
  applicationId: string;
}
