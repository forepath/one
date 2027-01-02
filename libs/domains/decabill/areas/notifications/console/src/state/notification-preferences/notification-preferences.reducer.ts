import type { UserNotificationPreferences } from '@decabill/notifications-api';
import { createReducer, on } from '@ngrx/store';

import { NotificationPreferencesActions } from './notification-preferences.actions';

export const NOTIFICATION_PREFERENCES_FEATURE_KEY = 'notificationPreferences';

export interface NotificationPreferencesState {
  preferences: UserNotificationPreferences | null;
  loading: boolean;
  /** Load failure (the switch stays hidden). */
  error: string | null;
  saving: boolean;
  /** Update failure (toast); separate from load errors. */
  saveError: string | null;
}

export const initialNotificationPreferencesState: NotificationPreferencesState = {
  preferences: null,
  loading: false,
  error: null,
  saving: false,
  saveError: null,
};

export const notificationPreferencesReducer = createReducer(
  initialNotificationPreferencesState,
  on(NotificationPreferencesActions.load, (state) => ({ ...state, loading: true, error: null })),
  on(NotificationPreferencesActions.loadSuccess, (state, { preferences }) => ({
    ...state,
    preferences,
    loading: false,
    error: null,
  })),
  on(NotificationPreferencesActions.loadFailure, (state, { error }) => ({ ...state, loading: false, error })),
  // Optimistic: the switch follows the click and is reverted on failure.
  on(NotificationPreferencesActions.update, (state, { changes }) => ({
    ...state,
    preferences: state.preferences ? { ...state.preferences, ...changes } : state.preferences,
    saving: true,
    saveError: null,
  })),
  on(NotificationPreferencesActions.updateSuccess, (state, { preferences }) => ({
    ...state,
    preferences,
    saving: false,
    saveError: null,
  })),
  on(NotificationPreferencesActions.updateFailure, (state, { error }) => ({
    ...state,
    saving: false,
    saveError: error,
  })),
  on(NotificationPreferencesActions.clear, () => initialNotificationPreferencesState),
);
