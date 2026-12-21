import { Injectable, inject } from '@angular/core';
import { Store } from '@ngrx/store';

import { notificationAdded } from '../state/notification-center/notification-center.actions';
import type { NotifyOptions } from '../types/notification-center.types';
import { buildNotificationEntry, notificationErrorMessage } from '../utils/notification-entry.utils';

/** Options of the shortcut methods (everything but severity and message). */
export type NotifyShortcutOptions = Omit<NotifyOptions, 'severity' | 'message'>;

/**
 * The one way to tell the user that something happened: a toast that closes on its own (errors stay until closed)
 * plus an entry in the notification center of this browser tab. Use inline alerts (`fpc-alert`) only for states
 * that stay true (page could not load, profile incomplete) and for errors next to an open form or dialog.
 *
 * Works in every app: without the notification center state (`provideNotificationCenter()`) calls are no-ops.
 */
@Injectable({
  providedIn: 'root',
})
export class NotifyService {
  private readonly store = inject(Store, { optional: true });

  /** Shows a notification; returns its id. */
  notify(options: NotifyOptions): string {
    const entry = buildNotificationEntry(options);

    if (entry.message || entry.title) {
      this.store?.dispatch(notificationAdded({ entry, toast: options.toast !== false }));
    }

    return entry.id;
  }

  success(message: string, options: NotifyShortcutOptions = {}): string {
    return this.notify({ ...options, severity: 'success', message });
  }

  info(message: string, options: NotifyShortcutOptions = {}): string {
    return this.notify({ ...options, severity: 'info', message });
  }

  warning(message: string, options: NotifyShortcutOptions = {}): string {
    return this.notify({ ...options, severity: 'warning', message });
  }

  /**
   * A result with a tone (e.g. `fpcBulkSummary` / `dbBulkSummary`: all succeeded, partly, failed). `null` is ignored,
   * so `notify.result(summary(result))` works for "nothing to report" too.
   */
  result(
    summary: { tone: 'success' | 'warning' | 'danger' | 'info'; message: string } | null | undefined,
    options: NotifyShortcutOptions = {},
  ): string | null {
    if (!summary?.message) {
      return null;
    }

    return this.notify({ ...options, severity: summary.tone, message: summary.message });
  }

  /** An error toast; `error` may be an error object (HTTP / Error), a store error string or a message. */
  error(error: unknown, options: NotifyShortcutOptions & { fallback?: string } = {}): string {
    const { fallback, ...rest } = options;

    return this.notify({ ...rest, severity: 'danger', message: notificationErrorMessage(error, fallback) });
  }
}
