import {
  InjectionToken,
  inject,
  provideEnvironmentInitializer,
  type EnvironmentProviders,
  type Provider,
} from '@angular/core';
import type { NotificationPresenter } from '@forepath/shared/frontend/util-contributor-ui';

export {
  notificationNumberParam,
  notificationParam,
  type NotificationFormat,
  type NotificationPresenter,
} from '@forepath/shared/frontend/util-contributor-ui';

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
