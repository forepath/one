import { createAction, props } from '@ngrx/store';

import type {
  DesktopNotificationPermission,
  NotificationEntry,
  NotificationStateChange,
  ServerNotificationEvent,
} from '../../types/notification-center.types';

/** A new notification (console feedback or a rendered server event). */
export const notificationAdded = createAction(
  '[Notification Center] Added',
  props<{ entry: NotificationEntry; toast: boolean }>(),
);
export const notificationToastDismissed = createAction(
  '[Notification Center] Toast Dismissed',
  props<{ id: string }>(),
);
export const dismissAllNotificationToasts = createAction('[Notification Center] Dismiss All Toasts');
export const markNotificationRead = createAction('[Notification Center] Mark Read', props<{ id: string }>());
export const markAllNotificationsRead = createAction('[Notification Center] Mark All Read');
/** `eventId` of a stored entry: the removal is sent to the server (and synced to the user's other tabs). */
export const removeNotification = createAction(
  '[Notification Center] Remove',
  props<{ id: string; eventId?: string | null }>(),
);
export const clearNotifications = createAction('[Notification Center] Clear');

export const setNotificationCenterPanelOpen = createAction(
  '[Notification Center] Set Panel Open',
  props<{ open: boolean }>(),
);
export const toggleNotificationCenterPanel = createAction('[Notification Center] Toggle Panel');

/** OS notifications: enabling asks the browser for permission first. */
export const setDesktopNotificationsEnabled = createAction(
  '[Notification Center] Set Desktop Notifications Enabled',
  props<{ enabled: boolean }>(),
);
export const desktopNotificationPermissionChanged = createAction(
  '[Notification Center] Desktop Permission Changed',
  props<{ permission: DesktopNotificationPermission; enable?: boolean }>(),
);

/** Live channel (server events). */
export const connectNotificationCenter = createAction('[Notification Center] Connect');
export const disconnectNotificationCenter = createAction('[Notification Center] Disconnect');
export const notificationCenterConnected = createAction('[Notification Center] Connected');
export const notificationCenterReconnecting = createAction('[Notification Center] Reconnecting');
export const notificationCenterConnectionLost = createAction(
  '[Notification Center] Connection Lost',
  props<{ error: string }>(),
);
export const notificationCenterDisconnected = createAction('[Notification Center] Disconnected');
/** (Re)load the stored history (after connecting, or to resync after a failed change). */
export const loadNotificationHistory = createAction('[Notification Center] Load History');
/** The stored history (newest first) replaces the stored entries of this tab; the console's own entries stay. */
export const notificationHistoryLoaded = createAction(
  '[Notification Center] History Loaded',
  props<{ entries: NotificationEntry[] }>(),
);
/** Another tab / device changed the stored notifications (or this tab, echoed by the server). */
export const notificationStateReceived = createAction(
  '[Notification Center] State Received',
  props<{ state: NotificationStateChange }>(),
);
export const serverNotificationReceived = createAction(
  '[Notification Center] Server Notification Received',
  props<{ event: ServerNotificationEvent }>(),
);
