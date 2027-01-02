/** Severity of a notification (toast colour, list icon). Mirrors the backend `InAppNotificationSeverity`. */
export type NotificationSeverity = 'success' | 'info' | 'warning' | 'danger';

/** In-app target of a notification (router commands, never an external URL). */
export interface NotificationLink {
  commands: readonly unknown[];
  queryParams?: Record<string, string | number | boolean | null | undefined>;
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

/** Locale-aware formatting for presenter texts. */
export interface NotificationFormat {
  locale: string;
  money(value: string | number | null | undefined, currency: string | null | undefined): string;
  date(value: string | Date | null | undefined): string;
  dateTime(value: string | Date | null | undefined): string;
  number(value: string | number | null | undefined): string;
}

/**
 * How one server event type is shown: title, message, link and (optionally) a different severity. Texts are
 * localized (`$localize`), so presenters are created in a factory. All texts are rendered as plain text.
 */
export interface NotificationPresenter {
  /** Short title ("Threat detected"). */
  title: string | ((event: ServerNotificationEvent, format: NotificationFormat) => string);
  /** One sentence about what happened. */
  message: string | ((event: ServerNotificationEvent, format: NotificationFormat) => string);
  /** In-app target (e.g. the service detail page). */
  link?: (event: ServerNotificationEvent) => NotificationLink | null;
  /** Overrides the server severity (e.g. by a status parameter). */
  severity?: (event: ServerNotificationEvent) => NotificationSeverity;
  /** Drop events this console does not want to show (e.g. events of the other console mode). */
  hidden?: (event: ServerNotificationEvent) => boolean;
}

export type NotificationPresenters = Readonly<Record<string, NotificationPresenter>>;
