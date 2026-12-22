import { createReducer, on } from '@ngrx/store';

import type {
  DesktopNotificationPermission,
  NotificationCenterConnectionState,
  NotificationEntry,
} from '../../types/notification-center.types';

import {
  clearNotifications,
  connectNotificationCenter,
  desktopNotificationPermissionChanged,
  disconnectNotificationCenter,
  dismissAllNotificationToasts,
  markAllNotificationsRead,
  markNotificationRead,
  notificationAdded,
  notificationCenterConnected,
  notificationCenterConnectionLost,
  notificationCenterDisconnected,
  notificationCenterReconnecting,
  notificationHistoryLoaded,
  notificationStateReceived,
  notificationToastDismissed,
  removeNotification,
  setDesktopNotificationsEnabled,
  setNotificationCenterPanelOpen,
  toggleNotificationCenterPanel,
} from './notification-center.actions';

export const NOTIFICATION_CENTER_FEATURE_KEY = 'notificationCenter';

/** Entries kept per tab (oldest are dropped first). */
export const NOTIFICATION_CENTER_MAX_ENTRIES = 200;

/** Identical notifications within this window are merged into one entry (with a counter). */
export const NOTIFICATION_MERGE_WINDOW_MS = 10_000;

/**
 * sessionStorage key of the OS notification switch: tab-specific like the notification center itself (a reload of
 * the same tab keeps the choice, other tabs and new sessions start with it off).
 */
export const DESKTOP_NOTIFICATIONS_STORAGE_KEY = 'fpc.notificationCenter.desktop';

export interface NotificationCenterState {
  /** Newest first. */
  entries: NotificationEntry[];
  /** Ids of the entries currently shown (or queued) as toasts, oldest first. */
  toasts: string[];
  panelOpen: boolean;
  desktopEnabled: boolean;
  desktopPermission: DesktopNotificationPermission;
  connection: NotificationCenterConnectionState;
}

export function readDesktopNotificationPermission(): DesktopNotificationPermission {
  const api = (globalThis as { Notification?: { permission?: string } }).Notification;

  if (!api || typeof api.permission !== 'string') {
    return 'unsupported';
  }

  return api.permission === 'granted' || api.permission === 'denied' ? api.permission : 'default';
}

function readStoredDesktopEnabled(permission: DesktopNotificationPermission): boolean {
  try {
    return permission === 'granted' && globalThis.sessionStorage?.getItem(DESKTOP_NOTIFICATIONS_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function createInitialNotificationCenterState(): NotificationCenterState {
  const desktopPermission = readDesktopNotificationPermission();

  return {
    entries: [],
    toasts: [],
    panelOpen: false,
    desktopEnabled: readStoredDesktopEnabled(desktopPermission),
    desktopPermission,
    connection: 'idle',
  };
}

function withoutToast(toasts: string[], id: string): string[] {
  return toasts.includes(id) ? toasts.filter((entry) => entry !== id) : toasts;
}

export const notificationCenterReducer = createReducer<NotificationCenterState>(
  createInitialNotificationCenterState(),
  on(notificationAdded, (state, { entry, toast }) => {
    // The same server event can arrive twice (several gateways / a reconnect): keep the first.
    if (entry.eventId && state.entries.some((existing) => existing.eventId === entry.eventId)) {
      return state;
    }

    const previous = state.entries.find(
      (existing) =>
        existing.dedupeKey === entry.dedupeKey &&
        Date.parse(entry.occurredAt) - Date.parse(existing.occurredAt) < NOTIFICATION_MERGE_WINDOW_MS,
    );

    if (previous) {
      const merged: NotificationEntry = {
        ...previous,
        occurredAt: entry.occurredAt,
        count: previous.count + 1,
        read: state.panelOpen,
        link: entry.link ?? previous.link,
      };

      return {
        ...state,
        entries: [merged, ...state.entries.filter((existing) => existing.id !== previous.id)],
        // Shown again (at the end of the stack) so the repetition is noticed.
        toasts: toast ? [...withoutToast(state.toasts, previous.id), previous.id] : state.toasts,
      };
    }

    const added: NotificationEntry = { ...entry, read: entry.read || state.panelOpen };
    const entries = [added, ...state.entries].slice(0, NOTIFICATION_CENTER_MAX_ENTRIES);
    const kept = new Set(entries.map((existing) => existing.id));

    return {
      ...state,
      entries,
      toasts: [...state.toasts.filter((id) => kept.has(id)), ...(toast ? [entry.id] : [])],
    };
  }),
  on(notificationHistoryLoaded, (state, { entries }) => {
    const loadedIds = new Set(entries.map((entry) => entry.eventId));
    // Keep this tab's entries for events the history does not contain (yet), e.g. one that arrived during the load.
    const kept = state.entries.filter((entry) => !entry.persisted || !loadedIds.has(entry.eventId));
    const byEvent = new Map(state.entries.filter((entry) => entry.persisted).map((entry) => [entry.eventId, entry]));
    // Entries already shown keep their id (open toasts, focus), with the server's read state.
    const merged = entries.map((entry) => {
      const existing = byEvent.get(entry.eventId);

      return existing ? { ...existing, read: entry.read, resolved: entry.resolved } : entry;
    });
    const all = [...kept, ...merged]
      .sort((a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt))
      .slice(0, NOTIFICATION_CENTER_MAX_ENTRIES);
    const ids = new Set(all.map((entry) => entry.id));

    return { ...state, entries: all, toasts: state.toasts.filter((id) => ids.has(id)) };
  }),
  on(notificationStateReceived, (state, { state: change }) => {
    switch (change.action) {
      case 'read': {
        const ids = new Set(change.ids);

        return {
          ...state,
          entries: state.entries.map((entry) =>
            entry.persisted && !entry.read && ids.has(entry.eventId ?? '') ? { ...entry, read: true } : entry,
          ),
        };
      }

      case 'read_all':
        return {
          ...state,
          entries: state.entries.map((entry) => (entry.persisted && !entry.read ? { ...entry, read: true } : entry)),
        };

      case 'removed': {
        const ids = new Set(change.ids);
        const entries = state.entries.filter((entry) => !(entry.persisted && ids.has(entry.eventId ?? '')));
        const kept = new Set(entries.map((entry) => entry.id));

        return { ...state, entries, toasts: state.toasts.filter((id) => kept.has(id)) };
      }

      case 'resolved': {
        // Resolved problems need no attention any more: resolved and read.
        const ids = new Set(change.ids);

        return {
          ...state,
          entries: state.entries.map((entry) =>
            entry.persisted && ids.has(entry.eventId ?? '') ? { ...entry, resolved: true, read: true } : entry,
          ),
        };
      }

      case 'cleared': {
        const entries = state.entries.filter((entry) => !entry.persisted);
        const kept = new Set(entries.map((entry) => entry.id));

        return { ...state, entries, toasts: state.toasts.filter((id) => kept.has(id)) };
      }

      default:
        return state;
    }
  }),
  on(notificationToastDismissed, (state, { id }) => ({ ...state, toasts: withoutToast(state.toasts, id) })),
  on(dismissAllNotificationToasts, (state) => ({ ...state, toasts: [] })),
  on(markNotificationRead, (state, { id }) => ({
    ...state,
    entries: state.entries.map((entry) => (entry.id === id && !entry.read ? { ...entry, read: true } : entry)),
  })),
  on(markAllNotificationsRead, (state) => ({
    ...state,
    entries: state.entries.some((entry) => !entry.read)
      ? state.entries.map((entry) => (entry.read ? entry : { ...entry, read: true }))
      : state.entries,
  })),
  on(removeNotification, (state, { id }) => ({
    ...state,
    entries: state.entries.filter((entry) => entry.id !== id),
    toasts: withoutToast(state.toasts, id),
  })),
  on(clearNotifications, (state) => ({ ...state, entries: [], toasts: [] })),
  on(setNotificationCenterPanelOpen, (state, { open }) => ({ ...state, panelOpen: open })),
  on(toggleNotificationCenterPanel, (state) => ({ ...state, panelOpen: !state.panelOpen })),
  on(setDesktopNotificationsEnabled, (state, { enabled }) => {
    // Enabling waits for the browser's permission when it was not granted yet (see the effects).
    const permission = readDesktopNotificationPermission();

    return { ...state, desktopPermission: permission, desktopEnabled: enabled && permission === 'granted' };
  }),
  on(desktopNotificationPermissionChanged, (state, { permission, enable }) => ({
    ...state,
    desktopPermission: permission,
    desktopEnabled: permission === 'granted' ? (enable ?? state.desktopEnabled) : false,
  })),
  on(connectNotificationCenter, (state) => ({
    ...state,
    connection: state.connection === 'live' ? 'live' : 'connecting',
  })),
  on(notificationCenterConnected, (state) => ({ ...state, connection: 'live' })),
  on(notificationCenterReconnecting, (state) => ({ ...state, connection: 'reconnecting' })),
  on(notificationCenterConnectionLost, (state) => ({ ...state, connection: 'offline' })),
  // Signing out forgets everything (the next user of this tab must not see the previous user's notifications).
  on(disconnectNotificationCenter, (state) => ({
    ...state,
    connection: 'idle',
    entries: [],
    toasts: [],
    panelOpen: false,
  })),
  on(notificationCenterDisconnected, (state) => ({ ...state, connection: 'idle' })),
);
