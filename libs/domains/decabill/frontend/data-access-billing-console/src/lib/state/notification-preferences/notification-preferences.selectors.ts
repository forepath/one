import { createFeatureSelector, createSelector } from '@ngrx/store';

import {
  NOTIFICATION_PREFERENCES_FEATURE_KEY,
  type NotificationPreferencesState,
} from './notification-preferences.reducer';

export const selectNotificationPreferencesState = createFeatureSelector<NotificationPreferencesState>(
  NOTIFICATION_PREFERENCES_FEATURE_KEY,
);

export const selectNotificationPreferences = createSelector(
  selectNotificationPreferencesState,
  (state) => state.preferences,
);

export const selectNotificationPreferencesLoading = createSelector(
  selectNotificationPreferencesState,
  (state) => state.loading,
);

export const selectNotificationPreferencesSaving = createSelector(
  selectNotificationPreferencesState,
  (state) => state.saving,
);

export const selectNotificationPreferencesSaveError = createSelector(
  selectNotificationPreferencesState,
  (state) => state.saveError,
);
