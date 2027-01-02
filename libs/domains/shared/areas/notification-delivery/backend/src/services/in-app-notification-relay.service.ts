import type {
  InAppDelivery,
  InAppNotificationRateLimit,
  InAppNotificationAudience,
  InAppNotificationDraft,
  InAppNotificationEvent,
} from '@forepath/notification-delivery-api';
import { normalizeInAppResolveKey, normalizeInAppRooms } from '@forepath/notification-delivery-api';
import { LiveService } from '@forepath/shared/backend/util-live';
import { Injectable, Logger, Optional } from '@nestjs/common';

import { IN_APP_NOTIFICATION_RATE_LIMIT } from '../constants/in-app-notification.constants';
import { sanitizeInAppNotificationDraft } from '../utils/in-app-draft.utils';

import { InAppNotificationBusService } from './in-app-notification-bus.service';
import { InAppNotificationStoreService } from './in-app-notification-store.service';

function pendingKey(scopeKey: string, resolveKey: string): string {
  return `${scopeKey}\u0000${resolveKey}`;
}

/** Upper bound of tracked rate-limit keys (oldest are dropped first). */
const MAX_RATE_KEYS = 5_000;

/**
 * Publishes in-app notifications to the consoles. Products call it from their event relays (rules that map business
 * events to audiences); modules reach it through a product sink that resolves the audience itself. Events are
 * sanitized (primitive params, plain text, capped), delivered live and stored per recipient (see the store).
 */
@Injectable()
export class InAppNotificationRelayService implements InAppDelivery {
  private readonly logger = new Logger(InAppNotificationRelayService.name);
  /** Rate-limit key → timestamps (ms) of the events in the current window. */
  private readonly rateWindows = new Map<string, number[]>();
  /** Stores still running per `scopeKey` + resolve key: a resolution waits for them (problem stored before it). */
  private readonly pendingStores = new Map<string, Set<Promise<unknown>>>();

  constructor(
    private readonly bus: InAppNotificationBusService,
    @Optional() private readonly store?: InAppNotificationStoreService,
    @Optional() private readonly live?: LiveService,
  ) {}

  /** Sends an event to the rooms of the audience; returns the sent event or `null` (invalid / no recipients). */
  publish(audience: InAppNotificationAudience, draft: InAppNotificationDraft): InAppNotificationEvent | null {
    const rooms = normalizeInAppRooms(audience.rooms);

    if (!audience.scopeKey || rooms.length === 0) {
      return null;
    }

    const event = sanitizeInAppNotificationDraft(draft);

    if (!event) {
      this.logger.warn(`Dropped invalid in-app notification of type "${String(draft?.type)}"`);

      return null;
    }

    this.bus.publish({ kind: 'event', scopeKey: audience.scopeKey, rooms, event });
    // Stored per recipient (history, read state, events missed while offline); failures never affect delivery.
    const stored = this.store?.store(audience.scopeKey, rooms, event);

    if (stored && event.resolveKey) {
      this.trackPending(pendingKey(audience.scopeKey, event.resolveKey), stored);
    }

    return event;
  }

  /**
   * Like {@link publish}, but at most `limit.events` per `rateKey` and window (module notices, chatty sources).
   * Returns `null` when the limit is reached.
   */
  publishLimited(
    rateKey: string,
    audience: InAppNotificationAudience,
    draft: InAppNotificationDraft,
    limit: InAppNotificationRateLimit = IN_APP_NOTIFICATION_RATE_LIMIT,
  ): InAppNotificationEvent | null {
    if (!this.take(rateKey, limit)) {
      return null;
    }

    return this.publish(audience, draft);
  }

  /**
   * The condition behind `resolveKey` cleared: every open stored notification with that key is marked resolved (and
   * read) for all its recipients, their sockets follow live. With `recovery`, a "back to normal" event is sent too
   * (only when something was open, so a repeated "all good" stays silent). Problems of this process still being stored
   * are awaited first; a problem stored later by another process is stored resolved (see the store), without recovery.
   */
  async resolve(
    scopeKey: string,
    resolveKey: string,
    recovery?: { audience: InAppNotificationAudience; draft: InAppNotificationDraft },
  ): Promise<number> {
    const key = normalizeInAppResolveKey(resolveKey);

    if (!scopeKey || !key || !this.store) {
      return 0;
    }

    const at = new Date();
    const pending = this.pendingStores.get(pendingKey(scopeKey, key));

    if (pending?.size) {
      await Promise.allSettled([...pending]);
    }

    const resolved = await this.store.resolve(scopeKey, key, at);

    if (resolved > 0 && recovery) {
      this.publish(recovery.audience, recovery.draft);
    }

    return resolved;
  }

  /** Checks the connections of a user again in every API process, for example after a new role or membership. */
  refreshUser(scopeKey: string, userId: string): void {
    if (scopeKey && userId) {
      this.bus.publish({ kind: 'refresh', scopeKey, userId });
      this.live?.recheck(scopeKey, userId);
    }
  }

  private trackPending(key: string, stored: Promise<unknown>): void {
    const set = this.pendingStores.get(key) ?? new Set<Promise<unknown>>();

    set.add(stored);
    this.pendingStores.set(key, set);
    void stored.finally(() => {
      set.delete(stored);

      if (set.size === 0 && this.pendingStores.get(key) === set) {
        this.pendingStores.delete(key);
      }
    });
  }

  private take(rateKey: string, limit: InAppNotificationRateLimit): boolean {
    const now = Date.now();
    const recent = (this.rateWindows.get(rateKey) ?? []).filter((at) => now - at < limit.windowMs);

    if (recent.length >= limit.events) {
      this.rateWindows.set(rateKey, recent);

      return false;
    }

    recent.push(now);
    this.rateWindows.delete(rateKey);
    this.rateWindows.set(rateKey, recent);

    if (this.rateWindows.size > MAX_RATE_KEYS) {
      const oldest = this.rateWindows.keys().next().value;

      if (oldest !== undefined) {
        this.rateWindows.delete(oldest);
      }
    }

    return true;
  }
}
