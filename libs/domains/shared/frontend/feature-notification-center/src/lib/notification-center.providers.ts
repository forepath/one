import type { EnvironmentProviders, Provider } from '@angular/core';
import {
  NOTIFICATION_CENTER_APP_NAME,
  NOTIFICATION_EVENT_RENDERER,
  notificationCenterStateProviders,
} from '@forepath/shared/frontend/data-access-notification-center';

import { NOTIFICATION_PRESENTER_REGISTRY } from './presenters/notification-presenter.types';
import { NotificationPresentersService } from './presenters/notification-presenters.service';

export interface NotificationCenterOptions {
  /** Product name, used as OS notification title for entries without a title. */
  appName?: string;
}

/**
 * Everything a console needs for toasts and the notification center, at application level: the NgRx slice, the
 * presenter service and the server event renderer. The live channel additionally needs
 * `NOTIFICATION_CENTER_ENVIRONMENT` + `NOTIFICATION_CENTER_SOCKET_AUTH`; products add their presenters with
 * `provideNotificationPresenters`.
 */
export function provideNotificationCenter(
  options: NotificationCenterOptions = {},
): Array<Provider | EnvironmentProviders> {
  return [
    ...notificationCenterStateProviders,
    NotificationPresentersService,
    { provide: NOTIFICATION_PRESENTER_REGISTRY, useExisting: NotificationPresentersService },
    {
      provide: NOTIFICATION_EVENT_RENDERER,
      useFactory: (presenters: NotificationPresentersService) => presenters.render.bind(presenters),
      deps: [NotificationPresentersService],
    },
    ...(options.appName ? [{ provide: NOTIFICATION_CENTER_APP_NAME, useValue: options.appName }] : []),
  ];
}
