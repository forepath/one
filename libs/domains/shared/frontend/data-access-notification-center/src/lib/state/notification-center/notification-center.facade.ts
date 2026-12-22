import { Injectable, inject } from '@angular/core';
import { Store } from '@ngrx/store';

import {
  clearNotifications,
  connectNotificationCenter,
  disconnectNotificationCenter,
  markAllNotificationsRead,
  markNotificationRead,
  notificationToastDismissed,
  removeNotification,
  setDesktopNotificationsEnabled,
  setNotificationCenterPanelOpen,
  toggleNotificationCenterPanel,
} from './notification-center.actions';
import {
  selectDesktopNotificationPermission,
  selectDesktopNotificationsEnabled,
  selectNotificationCenterConnection,
  selectNotificationCenterPanelOpen,
  selectNotificationEntries,
  selectNotificationUnreadCount,
  selectQueuedNotificationToastCount,
  selectVisibleNotificationToasts,
} from './notification-center.selectors';

/** Entry point of the notification center state for the shell components (toast host, bell, panel). */
@Injectable({
  providedIn: 'root',
})
export class NotificationCenterFacade {
  private readonly store = inject(Store);

  readonly entries$ = this.store.select(selectNotificationEntries);
  readonly unreadCount$ = this.store.select(selectNotificationUnreadCount);
  readonly panelOpen$ = this.store.select(selectNotificationCenterPanelOpen);
  readonly toasts$ = this.store.select(selectVisibleNotificationToasts);
  readonly queuedToastCount$ = this.store.select(selectQueuedNotificationToastCount);
  readonly desktopEnabled$ = this.store.select(selectDesktopNotificationsEnabled);
  readonly desktopPermission$ = this.store.select(selectDesktopNotificationPermission);
  readonly connection$ = this.store.select(selectNotificationCenterConnection);

  /** Starts the live channel of server events (signed-in sessions). */
  connect(): void {
    this.store.dispatch(connectNotificationCenter());
  }

  /** Ends the live channel and forgets every entry (sign-out). */
  disconnect(): void {
    this.store.dispatch(disconnectNotificationCenter());
  }

  dismissToast(id: string): void {
    this.store.dispatch(notificationToastDismissed({ id }));
  }

  markRead(id: string): void {
    this.store.dispatch(markNotificationRead({ id }));
  }

  markAllRead(): void {
    this.store.dispatch(markAllNotificationsRead());
  }

  /** Removes an entry; stored entries (`eventId`) are removed on the server too. */
  remove(id: string, eventId?: string | null): void {
    this.store.dispatch(removeNotification({ id, eventId }));
  }

  clear(): void {
    this.store.dispatch(clearNotifications());
  }

  setPanelOpen(open: boolean): void {
    this.store.dispatch(setNotificationCenterPanelOpen({ open }));
  }

  togglePanel(): void {
    this.store.dispatch(toggleNotificationCenterPanel());
  }

  setDesktopEnabled(enabled: boolean): void {
    this.store.dispatch(setDesktopNotificationsEnabled({ enabled }));
  }
}
