import { createAction, props } from '@ngrx/store';

import type {
  NotificationPreferences,
  UpdateNotificationPreferencesDto,
} from '../../types/notification-preferences.types';

/** Own live-notification preferences of the signed-in admin / manager. */
export const loadNotificationPreferences = createAction('[Notification Preferences] Load');

export const loadNotificationPreferencesSuccess = createAction(
  '[Notification Preferences] Load Success',
  props<{ preferences: NotificationPreferences }>(),
);

export const loadNotificationPreferencesFailure = createAction(
  '[Notification Preferences] Load Failure',
  props<{ error: string }>(),
);

export const updateNotificationPreferences = createAction(
  '[Notification Preferences] Update',
  props<{ changes: UpdateNotificationPreferencesDto }>(),
);

export const updateNotificationPreferencesSuccess = createAction(
  '[Notification Preferences] Update Success',
  props<{ preferences: NotificationPreferences }>(),
);

export const updateNotificationPreferencesFailure = createAction(
  '[Notification Preferences] Update Failure',
  props<{ error: string }>(),
);

export const clearNotificationPreferences = createAction('[Notification Preferences] Clear');
