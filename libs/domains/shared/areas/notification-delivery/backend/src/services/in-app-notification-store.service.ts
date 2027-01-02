import type {
  InAppNotificationEvent,
  InAppNotificationItem,
  InAppNotificationPage,
  InAppNotificationRecipientResolver,
  InAppNotificationSeverity,
  InAppNotificationStateChange,
} from '@forepath/notification-delivery-api';
import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit, Optional } from '@nestjs/common';

import {
  IN_APP_NOTIFICATION_CLEANUP_INTERVAL_MS,
  IN_APP_NOTIFICATION_PAGE_SIZE,
} from '../constants/in-app-notification.constants';
import { NOTIFICATION_DELIVERY_SETTINGS } from '../constants/notification-delivery.settings';
import { IN_APP_RECIPIENTS } from '../constants/notification-delivery.tokens';
import { InAppNotificationsRepository } from '../repositories/in-app-notifications.repository';
import type { NotificationDeliverySettings } from '../types/notification-delivery-settings.types';
import { normalizeIds } from '../utils/notification-ids.utils';

import { InAppNotificationBusService } from './in-app-notification-bus.service';

/**
 * Stores server events per recipient (event once, one recipient row per user with its read state), serves a user's
 * notification history and keeps all the user's sockets in sync (`state` bus messages). Retention: 30 days and at
 * most 500 notifications per user by default (`IN_APP_NOTIFICATION_RETENTION_DAYS`, `IN_APP_NOTIFICATION_MAX_PER_USER`).
 * Without a product recipient resolver nothing is stored (live delivery still works).
 */
@Injectable()
export class InAppNotificationStoreService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(InAppNotificationStoreService.name);
  private cleanupTimer: ReturnType<typeof setInterval> | null = null;

  constructor(
    private readonly notifications: InAppNotificationsRepository,
    private readonly bus: InAppNotificationBusService,
    @Inject(NOTIFICATION_DELIVERY_SETTINGS.token) private readonly settings: NotificationDeliverySettings,
    @Optional() @Inject(IN_APP_RECIPIENTS) private readonly resolver?: InAppNotificationRecipientResolver,
  ) {}

  onModuleInit(): void {
    if (!this.resolver) {
      return;
    }

    this.cleanupTimer = setInterval(() => void this.cleanup(), IN_APP_NOTIFICATION_CLEANUP_INTERVAL_MS);
    this.cleanupTimer.unref?.();
  }

  onModuleDestroy(): void {
    if (this.cleanupTimer) {
      clearInterval(this.cleanupTimer);
      this.cleanupTimer = null;
    }
  }

  /** Whether events are stored (a product resolver is registered). */
  isEnabled(): boolean {
    return !!this.resolver;
  }

  /** Stores an event for the users behind its rooms; failures are logged (live delivery is not affected). */
  async store(scopeKey: string, rooms: readonly string[], event: InAppNotificationEvent): Promise<number> {
    if (!this.resolver) {
      return 0;
    }

    try {
      const userIds = normalizeIds(await this.resolver.resolveUserIds(scopeKey, rooms));

      if (userIds.length === 0) {
        return 0;
      }

      const occurredAt = new Date(event.occurredAt);

      await this.notifications.add(scopeKey, event, occurredAt, userIds);

      if (event.resolveKey) {
        await this.applyEarlierResolution(scopeKey, event.resolveKey, event.id, occurredAt);
      }

      await this.trim(scopeKey, userIds);

      return userIds.length;
    } catch (error) {
      this.logger.warn(`Storing in-app notification ${event.type} failed: ${(error as Error)?.message ?? error}`);

      return 0;
    }
  }

  /** A page of the user's notifications, newest first (`before`: ISO time of the last item of the previous page). */
  async list(
    scopeKey: string,
    userId: string,
    options: { limit?: number; before?: string | null } = {},
  ): Promise<InAppNotificationPage> {
    const limit = Math.min(
      Math.max(1, Math.trunc(options.limit ?? IN_APP_NOTIFICATION_PAGE_SIZE.default)),
      IN_APP_NOTIFICATION_PAGE_SIZE.max,
    );
    const before = options.before ? new Date(options.before) : null;
    const rows = await this.notifications.listRows(
      scopeKey,
      userId,
      limit + 1,
      before && !Number.isNaN(before.getTime()) ? before : null,
    );
    const items = rows.slice(0, limit).map((row) => this.toItem(row));
    const unreadCount = await this.notifications.countUnread(scopeKey, userId);

    return {
      items,
      unreadCount,
      nextBefore: rows.length > limit ? (items[items.length - 1]?.occurredAt ?? null) : null,
    };
  }

  /** Marks notifications (or all of them) as read. */
  async markRead(scopeKey: string, userId: string, change: { ids?: readonly unknown[]; all?: boolean }): Promise<void> {
    if (change.all) {
      await this.notifications.markAllRead(scopeKey, userId);
      this.publishState(scopeKey, userId, { action: 'read_all' });

      return;
    }

    const ids = normalizeIds(change.ids);

    if (ids.length === 0) {
      return;
    }

    await this.notifications.markRead(scopeKey, userId, ids);
    this.publishState(scopeKey, userId, { action: 'read', ids });
  }

  /** Removes notifications from the user's history (other recipients keep theirs). */
  async remove(scopeKey: string, userId: string, ids: readonly unknown[]): Promise<void> {
    const valid = normalizeIds(ids);

    if (valid.length === 0) {
      return;
    }

    await this.notifications.remove(scopeKey, userId, valid);
    this.publishState(scopeKey, userId, { action: 'removed', ids: valid });
  }

  /**
   * Resolves every open notification of the scope with this key that occurred up to `at` (the condition cleared):
   * marks them resolved, marks them read for every recipient (resolved problems need no attention) and syncs the
   * recipients' sockets. The resolution is also recorded (see {@link applyEarlierResolution}), so a problem stored
   * after its resolution (relays run concurrently, possibly in another process) is stored resolved. Returns the number
   * of resolved notifications.
   */
  async resolve(scopeKey: string, resolveKey: string, at: Date = new Date()): Promise<number> {
    try {
      await this.notifications.recordResolution(scopeKey, resolveKey, at);

      return await this.markResolved(scopeKey, await this.notifications.resolveOpen(scopeKey, resolveKey, at));
    } catch (error) {
      this.logger.warn(`Resolving in-app notifications failed: ${(error as Error)?.message ?? error}`);

      return 0;
    }
  }

  /** Removes the user's whole history. */
  async clear(scopeKey: string, userId: string): Promise<void> {
    await this.notifications.clear(scopeKey, userId);
    this.publishState(scopeKey, userId, { action: 'cleared' });
  }

  /** Drops recipients past the retention and events nobody keeps any more. */
  async cleanup(now = new Date()): Promise<void> {
    try {
      await this.notifications.deleteBefore(new Date(now.getTime() - this.settings.noticeRetentionDays * 86_400_000));
    } catch (error) {
      this.logger.warn(`In-app notification cleanup failed: ${(error as Error)?.message ?? error}`);
    }
  }

  /**
   * A problem stored after the resolution of its condition (the resolving event won the race): stored resolved and read
   * right away, the recipients' sockets follow. A problem that occurred after the resolution stays open.
   */
  private async applyEarlierResolution(
    scopeKey: string,
    resolveKey: string,
    id: string,
    occurredAt: Date,
  ): Promise<void> {
    await this.markResolved(scopeKey, await this.notifications.applyResolution(scopeKey, resolveKey, id, occurredAt));
  }

  /** Marks resolved notifications read for all recipients and announces them per user; returns their count. */
  private async markResolved(scopeKey: string, ids: string[]): Promise<number> {
    if (ids.length === 0) {
      return 0;
    }

    const owners = await this.notifications.markReadForAll(scopeKey, ids);
    const byUser = new Map<string, string[]>();

    for (const owner of owners) {
      byUser.set(owner.userId, [...(byUser.get(owner.userId) ?? []), owner.notificationId]);
    }

    for (const [userId, userIds] of byUser) {
      this.publishState(scopeKey, userId, { action: 'resolved', ids: userIds });
    }

    return ids.length;
  }

  private async trim(scopeKey: string, userIds: readonly string[]): Promise<void> {
    for (const userId of userIds) {
      await this.notifications.trim(scopeKey, userId, this.settings.noticesPerUser);
    }
  }

  private publishState(scopeKey: string, userId: string, state: InAppNotificationStateChange): void {
    this.bus.publish({ kind: 'state', scopeKey, userId, state });
  }

  private toItem(row: Record<string, unknown>): InAppNotificationItem {
    const occurred = row['n_occurred_at'] as Date | string;
    const readAt = row['r_read_at'] as Date | string | null;
    const resolvedAt = row['n_resolved_at'] as Date | string | null;
    const defaultMessage = row['n_default_message'] as InAppNotificationItem['defaultMessage'] | null;

    return {
      id: String(row['n_id']),
      type: String(row['n_type']),
      severity: String(row['n_severity']) as InAppNotificationSeverity,
      occurredAt: new Date(occurred).toISOString(),
      params: (row['n_params'] as InAppNotificationItem['params']) ?? {},
      source: String(row['n_source']),
      ...(defaultMessage ? { defaultMessage } : {}),
      readAt: readAt ? new Date(readAt).toISOString() : null,
      resolvedAt: resolvedAt ? new Date(resolvedAt).toISOString() : null,
    };
  }
}
