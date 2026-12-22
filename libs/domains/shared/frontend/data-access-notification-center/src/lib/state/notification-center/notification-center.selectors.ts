import { createFeatureSelector, createSelector } from '@ngrx/store';

import type { NotificationEntry } from '../../types/notification-center.types';

import { NOTIFICATION_CENTER_FEATURE_KEY, type NotificationCenterState } from './notification-center.reducer';

/** Toasts shown at once; further toasts wait until one closes. */
export const NOTIFICATION_MAX_VISIBLE_TOASTS = 4;

export const selectNotificationCenterState = createFeatureSelector<NotificationCenterState>(
  NOTIFICATION_CENTER_FEATURE_KEY,
);

export const selectNotificationEntries = createSelector(selectNotificationCenterState, (state) => state.entries);
export const selectNotificationUnreadCount = createSelector(
  selectNotificationEntries,
  (entries) => entries.filter((entry) => !entry.read).length,
);
export const selectNotificationCenterPanelOpen = createSelector(
  selectNotificationCenterState,
  (state) => state.panelOpen,
);
export const selectDesktopNotificationsEnabled = createSelector(
  selectNotificationCenterState,
  (state) => state.desktopEnabled,
);
export const selectDesktopNotificationPermission = createSelector(
  selectNotificationCenterState,
  (state) => state.desktopPermission,
);
export const selectNotificationCenterConnection = createSelector(
  selectNotificationCenterState,
  (state) => state.connection,
);

/** The toasts on screen (oldest on top), at most {@link NOTIFICATION_MAX_VISIBLE_TOASTS}. */
export const selectVisibleNotificationToasts = createSelector(selectNotificationCenterState, (state) => {
  const byId = new Map(state.entries.map((entry) => [entry.id, entry]));

  return state.toasts
    .map((id) => byId.get(id))
    .filter((entry): entry is NotificationEntry => !!entry)
    .slice(0, NOTIFICATION_MAX_VISIBLE_TOASTS);
});

/** Toasts waiting for a free slot. */
export const selectQueuedNotificationToastCount = createSelector(selectNotificationCenterState, (state) =>
  Math.max(0, state.toasts.length - NOTIFICATION_MAX_VISIBLE_TOASTS),
);
