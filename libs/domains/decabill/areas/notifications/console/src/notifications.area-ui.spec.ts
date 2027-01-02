import { TestBed } from '@angular/core/testing';
import {
  NOTIFICATION_PREFERENCES,
  NOTIFICATION_ROUTE_FIELDS,
  NOTIFICATION_ROUTING_FIELDS,
} from '@forepath/decabill/frontend/util-contributor-host';
import { provideEffects } from '@ngrx/effects';
import { provideStore } from '@ngrx/store';

import { CustomerEventsPreferenceComponent } from './components/customer-events-preference/customer-events-preference.component';
import { NotificationRouteFieldsComponent } from './components/notification-route-fields/notification-route-fields.component';
import { NotificationRoutingFieldsComponent } from './components/notification-routing-fields/notification-routing-fields.component';
import notifications, { provideNotificationFields } from './notifications.area-ui';
import { NotificationPreferencesService } from './services/notification-preferences.service';

describe('notifications', () => {
  it('has the key of its backend part', () => {
    expect(notifications).toMatchObject({ key: 'notifications' });
  });

  it('offers the fields for pages of other areas', () => {
    TestBed.configureTestingModule({ providers: [provideStore(), provideEffects(), provideNotificationFields()] });
    TestBed.overrideProvider(NotificationPreferencesService, { useValue: {} });

    expect(TestBed.inject(NOTIFICATION_PREFERENCES)).toBe(CustomerEventsPreferenceComponent);
    expect(TestBed.inject(NOTIFICATION_ROUTE_FIELDS)).toBe(NotificationRouteFieldsComponent);
    expect(TestBed.inject(NOTIFICATION_ROUTING_FIELDS)).toBe(NotificationRoutingFieldsComponent);
  });
});
