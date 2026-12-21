import { createReducer, on } from '@ngrx/store';

import type { NotificationPreferences } from '../../types/notification-preferences.types';

import {
  clearNotificationPreferences,
  loadNotificationPreferences,
  loadNotificationPreferencesFailure,
  loadNotificationPreferencesSuccess,
  updateNotificationPreferences,
  updateNotificationPreferencesFailure,
  updateNotificationPreferencesSuccess,
} from './notification-preferences.actions';

export const NOTIFICATION_PREFERENCES_FEATURE_KEY = 'notificationPreferences';

export interface NotificationPreferencesState {
  preferences: NotificationPreferences | null;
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
  on(loadNotificationPreferences, (state) => ({ ...state, loading: true, error: null })),
  on(loadNotificationPreferencesSuccess, (state, { preferences }) => ({
    ...state,
    preferences,
    loading: false,
    error: null,
  })),
  on(loadNotificationPreferencesFailure, (state, { error }) => ({ ...state, loading: false, error })),
  // Optimistic: the switch follows the click and is reverted on failure.
  on(updateNotificationPreferences, (state, { changes }) => ({
    ...state,
    preferences: state.preferences ? { ...state.preferences, ...changes } : state.preferences,
    saving: true,
    saveError: null,
  })),
  on(updateNotificationPreferencesSuccess, (state, { preferences }) => ({
    ...state,
    preferences,
    saving: false,
    saveError: null,
  })),
  on(updateNotificationPreferencesFailure, (state, { error }) => ({ ...state, saving: false, saveError: error })),
  on(clearNotificationPreferences, () => initialNotificationPreferencesState),
);
