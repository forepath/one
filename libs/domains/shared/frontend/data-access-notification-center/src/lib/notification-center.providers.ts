import type { EnvironmentProviders, Provider } from '@angular/core';
import { provideEffects } from '@ngrx/effects';
import { provideState } from '@ngrx/store';

import { notificationCenterEffects } from './state/notification-center/notification-center.effects';
import {
  NOTIFICATION_CENTER_FEATURE_KEY,
  notificationCenterReducer,
} from './state/notification-center/notification-center.reducer';

/**
 * NgRx state of the notification center (provide it at application level so every feature can notify). The live
 * channel additionally needs `NOTIFICATION_CENTER_ENVIRONMENT` and `NOTIFICATION_CENTER_SOCKET_AUTH`.
 */
export const notificationCenterStateProviders: Array<Provider | EnvironmentProviders> = [
  provideState(NOTIFICATION_CENTER_FEATURE_KEY, notificationCenterReducer),
  provideEffects(notificationCenterEffects),
];
