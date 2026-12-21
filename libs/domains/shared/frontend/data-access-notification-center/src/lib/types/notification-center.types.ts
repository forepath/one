/** Severity of a notification (toast colour, list icon). Mirrors the backend `InAppNotificationSeverity`. */
export type NotificationSeverity = 'success' | 'info' | 'warning' | 'danger';

export const NOTIFICATION_SEVERITIES: readonly NotificationSeverity[] = ['success', 'info', 'warning', 'danger'];

/** In-app target of a notification (router commands, never an external URL). */
export interface NotificationLink {
  commands: readonly unknown[];
  queryParams?: Record<string, string | number | boolean | null | undefined>;
}

/**
 * One entry of the notification center. Server events are stored per user (history, read state, synced across tabs
 * and devices); the console's own feedback lives in this tab only and is gone after a reload.
 */
export interface NotificationEntry {
  id: string;
  severity: NotificationSeverity;
  title: string | null;
  message: string;
  /** `app` (console feedback), `platform` (server events) or the key of the module that sent it. */
  source: string;
  /** Event type of server events / a stable key of app feedback (filtering, presenters). */
  type: string | null;
  link: NotificationLink | null;
  /** ISO timestamp of the (last) occurrence. */
  occurredAt: string;
  read: boolean;
  /** Identical notifications in quick succession are merged; this counts them. */
  count: number;
  /** Merge key (see {@link NotifyOptions.dedupeKey}). */
  dedupeKey: string;
  /** Id of the server event (one OS notification across tabs); `null` for console feedback. */
  eventId: string | null;
  /** Toast lifetime in ms; `0` keeps the toast until it is closed. */
  toastTimeoutMs: number;
  /** Raise an OS notification when the tab is not visible (server danger / warning events). */
  desktop: boolean;
  /** Stored on the server (read / remove / clear go to the API and sync to the user's other tabs). */
  persisted: boolean;
  /** The problem this entry reported has cleared (stored server events with a resolve key). */
  resolved: boolean;
}

/** Input of `NotifyService.notify`. */
export interface NotifyOptions {
  severity: NotificationSeverity;
  message: string;
  title?: string | null;
  type?: string | null;
  source?: string;
  link?: NotificationLink | null;
  /** Merge key; defaults to severity + title + message. */
  dedupeKey?: string;
  /** Toast lifetime in ms (default per severity, `0` = until closed). */
  timeoutMs?: number;
  /** Show a toast (default `true`); `false` only records the entry in the notification center. */
  toast?: boolean;
  /** Raise an OS notification while the tab is hidden (default `false`). */
  desktop?: boolean;
  eventId?: string | null;
  /** Defaults to now. */
  occurredAt?: string;
  /** Stored server event (see {@link NotificationEntry.persisted}). */
  persisted?: boolean;
  /** Already read (stored entries loaded from the history). */
  read?: boolean;
  /** The reported problem has cleared already. */
  resolved?: boolean;
}

/** Plain-text fallback message per language (server events of modules without a console presenter). */
export interface NotificationDefaultMessage {
  en?: string;
  de?: string;
}

/** Event pushed by the in-app notification socket (`notification`). */
export interface ServerNotificationEvent {
  id: string;
  type: string;
  severity: NotificationSeverity;
  occurredAt: string;
  params: Record<string, string | number | boolean | null>;
  source: string;
  defaultMessage?: NotificationDefaultMessage;
}

/** A stored server event with its read state (history endpoint). */
export interface StoredServerNotification extends ServerNotificationEvent {
  readAt: string | null;
  resolvedAt?: string | null;
}

/** One page of the user's stored notifications, newest first. */
export interface StoredNotificationPage {
  items: StoredServerNotification[];
  unreadCount: number;
  nextBefore: string | null;
}

/** A change of the stored notifications pushed to all the user's sockets (`notificationState`). */
export type NotificationStateChange =
  | { action: 'read'; ids: string[] }
  | { action: 'read_all' }
  | { action: 'removed'; ids: string[] }
  | { action: 'cleared' }
  | { action: 'resolved'; ids: string[] };

export type NotificationCenterConnectionState = 'idle' | 'connecting' | 'live' | 'reconnecting' | 'offline';

/** Permission state of OS notifications in this browser (`unsupported` without the Notification API). */
export type DesktopNotificationPermission = 'default' | 'granted' | 'denied' | 'unsupported';
