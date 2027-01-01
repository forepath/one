import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, LessThan, Repository } from 'typeorm';

import { InAppNotificationBusService } from './in-app-notification-bus.service';
import {
  IN_APP_NOTIFICATION_CLEANUP_INTERVAL_MS,
  IN_APP_NOTIFICATION_DEFAULT_MAX_PER_USER,
  IN_APP_NOTIFICATION_DEFAULT_RETENTION_DAYS,
  IN_APP_NOTIFICATION_MAX_BULK_IDS,
  IN_APP_NOTIFICATION_PAGE_SIZE,
  IN_APP_NOTIFICATION_RECIPIENT_RESOLVER,
} from './in-app-notification.constants';
import { InAppNotificationEntity, InAppNotificationRecipientEntity } from './in-app-notification.entities';
import type {
  InAppNotificationEvent,
  InAppNotificationItem,
  InAppNotificationPage,
  InAppNotificationRecipientResolver,
  InAppNotificationSeverity,
  InAppNotificationStateChange,
} from './in-app-notification.types';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function readPositiveInt(name: string, fallback: number): number {
  const value = Number.parseInt(process.env[name] ?? '', 10);

  return Number.isFinite(value) && value > 0 ? value : fallback;
}

/** Valid, distinct notification ids (capped). */
function normalizeIds(ids: readonly unknown[] | undefined): string[] {
  return [...new Set((ids ?? []).filter((id): id is string => typeof id === 'string' && UUID_PATTERN.test(id)))].slice(
    0,
    IN_APP_NOTIFICATION_MAX_BULK_IDS,
  );
}

/** Ids of an `UPDATE ... RETURNING id` (TypeORM's postgres driver returns `[rows, count]`, others the rows). */
function returnedIds(result: unknown): string[] {
  const rows = Array.isArray(result) && Array.isArray(result[0]) ? result[0] : result;

  return Array.isArray(rows)
    ? rows.map((row) => (row as { id?: unknown })?.id).filter((id): id is string => typeof id === 'string')
    : [];
}

/**
 * Stores server events per recipient (event once, one recipient row per user with its read state), serves a user's
 * notification history and keeps all the user's sockets in sync (`state` bus messages). Retention: 30 days and at
 * most 500 notifications per user by default (`IN_APP_NOTIFICATION_RETENTION_DAYS`, `IN_APP_NOTIFICATION_MAX_PER_USER`).
 * Without a product recipient resolver nothing is stored (live delivery still works).
 */
@Injectable()
export class InAppNotificationStoreService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(InAppNotificationStoreService.name);
  private readonly retentionDays = readPositiveInt(
    'IN_APP_NOTIFICATION_RETENTION_DAYS',
    IN_APP_NOTIFICATION_DEFAULT_RETENTION_DAYS,
  );
  private readonly maxPerUser = readPositiveInt(
    'IN_APP_NOTIFICATION_MAX_PER_USER',
    IN_APP_NOTIFICATION_DEFAULT_MAX_PER_USER,
  );
  private cleanupTimer: ReturnType<typeof setInterval> | null = null;

  constructor(
    @InjectRepository(InAppNotificationEntity) private readonly notifications: Repository<InAppNotificationEntity>,
    @InjectRepository(InAppNotificationRecipientEntity)
    private readonly recipients: Repository<InAppNotificationRecipientEntity>,
    private readonly bus: InAppNotificationBusService,
    @Optional()
    @Inject(IN_APP_NOTIFICATION_RECIPIENT_RESOLVER)
    private readonly resolver?: InAppNotificationRecipientResolver,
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

      await this.notifications
        .createQueryBuilder()
        .insert()
        .values({
          id: event.id,
          scopeKey,
          type: event.type,
          severity: event.severity,
          source: event.source,
          params: event.params,
          defaultMessage: event.defaultMessage ?? null,
          resolveKey: event.resolveKey ?? null,
          occurredAt,
        })
        .orIgnore()
        .execute();
      await this.recipients
        .createQueryBuilder()
        .insert()
        .values(userIds.map((userId) => ({ notificationId: event.id, userId, scopeKey, occurredAt, readAt: null })))
        .orIgnore()
        .execute();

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
    const query = this.recipients
      .createQueryBuilder('r')
      .innerJoinAndSelect(InAppNotificationEntity, 'n', 'n.id = r.notification_id')
      .where('r.scope_key = :scopeKey AND r.user_id = :userId', { scopeKey, userId })
      .orderBy('r.occurred_at', 'DESC')
      .addOrderBy('r.notification_id', 'DESC')
      .limit(limit + 1);

    if (before && !Number.isNaN(before.getTime())) {
      query.andWhere('r.occurred_at < :before', { before });
    }

    const rows = await query.getRawMany<Record<string, unknown>>();
    const items = rows.slice(0, limit).map((row) => this.toItem(row));
    const unreadCount = await this.recipients.count({ where: { scopeKey, userId, readAt: IsNull() } });

    return {
      items,
      unreadCount,
      nextBefore: rows.length > limit ? (items[items.length - 1]?.occurredAt ?? null) : null,
    };
  }

  /** Marks notifications (or all of them) as read. */
  async markRead(scopeKey: string, userId: string, change: { ids?: readonly unknown[]; all?: boolean }): Promise<void> {
    if (change.all) {
      await this.recipients.update({ scopeKey, userId, readAt: IsNull() }, { readAt: new Date() });
      this.publishState(scopeKey, userId, { action: 'read_all' });

      return;
    }

    const ids = normalizeIds(change.ids);

    if (ids.length === 0) {
      return;
    }

    await this.recipients.update(
      { scopeKey, userId, notificationId: In(ids), readAt: IsNull() },
      { readAt: new Date() },
    );
    this.publishState(scopeKey, userId, { action: 'read', ids });
  }

  /** Removes notifications from the user's history (other recipients keep theirs). */
  async remove(scopeKey: string, userId: string, ids: readonly unknown[]): Promise<void> {
    const valid = normalizeIds(ids);

    if (valid.length === 0) {
      return;
    }

    await this.recipients.delete({ scopeKey, userId, notificationId: In(valid) });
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
      await this.notifications.query(
        `INSERT INTO in_app_notification_resolutions (scope_key, resolve_key, resolved_at) VALUES ($1, $2, $3)
         ON CONFLICT (scope_key, resolve_key)
         DO UPDATE SET resolved_at = GREATEST(in_app_notification_resolutions.resolved_at, EXCLUDED.resolved_at)`,
        [scopeKey, resolveKey, at],
      );

      const resolved = (await this.notifications.query(
        `UPDATE in_app_notifications SET resolved_at = $3
         WHERE scope_key = $1 AND resolve_key = $2 AND resolved_at IS NULL AND occurred_at <= $3
         RETURNING id`,
        [scopeKey, resolveKey, at],
      )) as unknown;

      return await this.markResolved(scopeKey, returnedIds(resolved));
    } catch (error) {
      this.logger.warn(`Resolving in-app notifications failed: ${(error as Error)?.message ?? error}`);

      return 0;
    }
  }

  /** Removes the user's whole history. */
  async clear(scopeKey: string, userId: string): Promise<void> {
    await this.recipients.delete({ scopeKey, userId });
    this.publishState(scopeKey, userId, { action: 'cleared' });
  }

  /** Drops recipients past the retention and events nobody keeps any more. */
  async cleanup(now = new Date()): Promise<void> {
    try {
      const cutoff = new Date(now.getTime() - this.retentionDays * 86_400_000);

      await this.recipients.delete({ occurredAt: LessThan(cutoff) });
      await this.notifications
        .createQueryBuilder()
        .delete()
        .where(
          'NOT EXISTS (SELECT 1 FROM in_app_notification_recipients r WHERE r.notification_id = in_app_notifications.id)',
        )
        .execute();
      await this.notifications.query(`DELETE FROM in_app_notification_resolutions WHERE resolved_at < $1`, [cutoff]);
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
    const resolved = (await this.notifications.query(
      `UPDATE in_app_notifications n SET resolved_at = r.resolved_at
       FROM in_app_notification_resolutions r
       WHERE n.id = $3 AND n.resolved_at IS NULL AND r.scope_key = $1 AND r.resolve_key = $2
         AND r.resolved_at >= $4
       RETURNING n.id`,
      [scopeKey, resolveKey, id, occurredAt],
    )) as unknown;

    await this.markResolved(scopeKey, returnedIds(resolved));
  }

  /** Marks resolved notifications read for all recipients and announces them per user; returns their count. */
  private async markResolved(scopeKey: string, ids: string[]): Promise<number> {
    if (ids.length === 0) {
      return 0;
    }

    await this.recipients.update({ scopeKey, notificationId: In(ids), readAt: IsNull() }, { readAt: new Date() });

    const owners = await this.recipients.find({
      where: { scopeKey, notificationId: In(ids) },
      select: { userId: true, notificationId: true },
    });
    const byUser = new Map<string, string[]>();

    for (const owner of owners) {
      byUser.set(owner.userId, [...(byUser.get(owner.userId) ?? []), owner.notificationId]);
    }

    for (const [userId, userIds] of byUser) {
      this.publishState(scopeKey, userId, { action: 'resolved', ids: userIds });
    }

    return ids.length;
  }

  /**
   * Keeps the newest `maxPerUser` notifications of each user. Events are stored concurrently: rows another process is
   * already trimming are skipped instead of waited for (waiting for each other ended in deadlocks).
   */
  private async trim(scopeKey: string, userIds: readonly string[]): Promise<void> {
    for (const userId of userIds) {
      await this.recipients.query(
        `DELETE FROM in_app_notification_recipients WHERE scope_key = $1 AND user_id = $2 AND notification_id IN (
           SELECT notification_id FROM in_app_notification_recipients
           WHERE scope_key = $1 AND user_id = $2 AND notification_id IN (
             SELECT notification_id FROM in_app_notification_recipients WHERE scope_key = $1 AND user_id = $2
             ORDER BY occurred_at DESC, notification_id DESC OFFSET $3
           )
           FOR UPDATE SKIP LOCKED
         )`,
        [scopeKey, userId, this.maxPerUser],
      );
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
