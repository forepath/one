import {
  InjectionToken,
  inject,
  provideEnvironmentInitializer,
  type EnvironmentProviders,
  type Provider,
} from '@angular/core';
import type {
  NotificationLink,
  NotificationSeverity,
  ServerNotificationEvent,
} from '@forepath/shared/frontend/data-access-notification-center';

/** Locale-aware formatting for presenter texts. */
export interface NotificationFormat {
  locale: string;
  money(value: string | number | null | undefined, currency: string | null | undefined): string;
  date(value: string | Date | null | undefined): string;
  dateTime(value: string | Date | null | undefined): string;
  number(value: string | number | null | undefined): string;
}

/** Event parameter as display text (`''` when missing). */
export function notificationParam(event: Pick<ServerNotificationEvent, 'params'>, key: string): string {
  const value = event.params?.[key];

  return value === null || value === undefined ? '' : String(value);
}

/** Numeric event parameter (`0` when missing or not a number). */
export function notificationNumberParam(event: Pick<ServerNotificationEvent, 'params'>, key: string): number {
  const value = Number(event.params?.[key]);

  return Number.isFinite(value) ? value : 0;
}

/**
 * How one server event type is shown: title, message, link and (optionally) a different severity. Texts are
 * localized by the application (`$localize`), so presenters are created in a factory (see
 * {@link provideNotificationPresenters}). All texts are rendered as plain text.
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

/** Presenters contributed by one application, library or first-party module. */
export interface NotificationPresenterSet {
  types: Readonly<Record<string, NotificationPresenter>>;
  /** Display names of event sources (module keys), e.g. `{ antivirus: 'Antivirus' }`. */
  sources?: Readonly<Record<string, string>>;
}

export const NOTIFICATION_PRESENTERS = new InjectionToken<readonly NotificationPresenterSet[]>(
  'NotificationPresenters',
);

/**
 * Contribute presenters. The factory runs in an injection context after the locale is loaded, so `$localize` texts
 * are translated.
 */
export function provideNotificationPresenters(factory: () => NotificationPresenterSet): Provider {
  return { provide: NOTIFICATION_PRESENTERS, useFactory: factory, multi: true };
}

/**
 * Contribute presenters from a lazily loaded feature (route `providers`): registered with the application's
 * `NotificationPresentersService` when the route's injector is created. Use it for presenters that live in the
 * feature library, so the application bundle does not import them.
 */
export function provideRouteNotificationPresenters(factory: () => NotificationPresenterSet): EnvironmentProviders {
  return provideEnvironmentInitializer(() => {
    inject(NOTIFICATION_PRESENTER_REGISTRY, { optional: true })?.register(factory());
  });
}

/** The presenter registry (the application's `NotificationPresentersService`). */
export interface NotificationPresenterRegistry {
  register(set: NotificationPresenterSet): void;
}

export const NOTIFICATION_PRESENTER_REGISTRY = new InjectionToken<NotificationPresenterRegistry>(
  'NotificationPresenterRegistry',
);
