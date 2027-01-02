import { type EnvironmentProviders, makeEnvironmentProviders } from '@angular/core';
import {
  defineDecabillAreaUi,
  NOTIFICATION_PREFERENCES,
  NOTIFICATION_ROUTE_FIELDS,
  NOTIFICATION_ROUTING_FIELDS,
} from '@forepath/decabill/frontend/util-contributor-host';
import { provideEffects } from '@ngrx/effects';
import { provideState } from '@ngrx/store';

import { CustomerEventsPreferenceComponent } from './components/customer-events-preference/customer-events-preference.component';
import { NotificationRouteFieldsComponent } from './components/notification-route-fields/notification-route-fields.component';
import { NotificationRoutingFieldsComponent } from './components/notification-routing-fields/notification-routing-fields.component';
import { NotificationPreferencesService } from './services/notification-preferences.service';
import { notificationPreferencesEffects } from './state/notification-preferences/notification-preferences.effects';
import { NotificationPreferencesFacade } from './state/notification-preferences/notification-preferences.facade';
import {
  NOTIFICATION_PREFERENCES_FEATURE_KEY,
  notificationPreferencesReducer,
} from './state/notification-preferences/notification-preferences.reducer';

/** Who receives the emails of a customer, and what staff want to see. */
export default defineDecabillAreaUi({
  key: 'notifications',
  displayName: () => $localize`:@@notifications-name:Notifications`,
});

/** The fields that pages of other areas show. */
export function provideNotificationFields(): EnvironmentProviders {
  return makeEnvironmentProviders([
    NotificationPreferencesService,
    NotificationPreferencesFacade,
    provideState(NOTIFICATION_PREFERENCES_FEATURE_KEY, notificationPreferencesReducer),
    provideEffects(notificationPreferencesEffects),
    { provide: NOTIFICATION_PREFERENCES, useValue: CustomerEventsPreferenceComponent },
    { provide: NOTIFICATION_ROUTE_FIELDS, useValue: NotificationRouteFieldsComponent },
    { provide: NOTIFICATION_ROUTING_FIELDS, useValue: NotificationRoutingFieldsComponent },
  ]);
}
