import type { NotificationEntry, NotificationSeverity, NotifyOptions } from '../types/notification-center.types';

/** Default toast lifetime per severity (ms); errors stay until closed. */
export const NOTIFICATION_TOAST_TIMEOUTS: Readonly<Record<NotificationSeverity, number>> = {
  success: 5_000,
  info: 7_000,
  warning: 10_000,
  danger: 0,
};

let sequence = 0;

/** Unique id of a console-side entry. */
export function createNotificationId(): string {
  const crypto = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;

  if (crypto?.randomUUID) {
    return crypto.randomUUID();
  }

  sequence += 1;

  return `n-${Date.now().toString(36)}-${sequence.toString(36)}`;
}

/** A complete entry from notify options (defaults: source `app`, timeout per severity). */
export function buildNotificationEntry(options: NotifyOptions): NotificationEntry {
  const title = options.title?.trim() || null;
  const message = options.message?.trim() ?? '';

  return {
    id: createNotificationId(),
    severity: options.severity,
    title,
    message,
    source: options.source || 'app',
    type: options.type ?? null,
    link: options.link ?? null,
    occurredAt: options.occurredAt ?? new Date().toISOString(),
    read: false,
    count: 1,
    dedupeKey: options.dedupeKey ?? `${options.severity}|${title ?? ''}|${message}`,
    eventId: options.eventId ?? null,
    toastTimeoutMs: Math.max(0, options.timeoutMs ?? NOTIFICATION_TOAST_TIMEOUTS[options.severity]),
    desktop: options.desktop === true,
    persisted: options.persisted === true,
    resolved: options.resolved === true,
    ...(options.read ? { read: true } : {}),
  };
}

/**
 * The user-facing message of an error (HTTP error bodies `{ message }` / `{ message: string[] }`, `Error`, strings),
 * with a fallback for everything else. The shared form of the `normalizeError` helpers of the effects.
 */
export function notificationErrorMessage(error: unknown, fallback = 'An unexpected error occurred'): string {
  if (typeof error === 'string') {
    return error.trim() || fallback;
  }

  if (error && typeof error === 'object') {
    const candidate = error as { error?: unknown; message?: unknown; status?: unknown; name?: unknown };

    // HttpErrorResponse: prefer the server's message over Angular's generic "Http failure response ..." text.
    if (candidate.name === 'HttpErrorResponse' || ('status' in candidate && 'error' in candidate)) {
      const body = candidate.error as { message?: unknown } | string | null | undefined;
      const bodyMessage = typeof body === 'string' ? body : body?.message;

      if (Array.isArray(bodyMessage) && bodyMessage.length > 0) {
        return bodyMessage.map(String).join(', ');
      }

      if (typeof bodyMessage === 'string' && bodyMessage.trim()) {
        return bodyMessage;
      }
    }

    if (typeof candidate.message === 'string' && candidate.message.trim()) {
      return candidate.message;
    }
  }

  return fallback;
}
