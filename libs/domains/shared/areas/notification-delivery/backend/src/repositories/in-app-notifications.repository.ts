import type { InAppNotificationEvent } from '@forepath/notification-delivery-api';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, LessThan, Repository } from 'typeorm';

import { InAppNotificationRecipientEntity } from '../entities/in-app-notification-recipient.entity';
import { InAppNotificationEntity } from '../entities/in-app-notification.entity';
import { returnedIds } from '../utils/notification-ids.utils';

/** Stored notices, with a row per recipient for what they have read. */
@Injectable()
export class InAppNotificationsRepository {
  constructor(
    @InjectRepository(InAppNotificationEntity) private readonly notifications: Repository<InAppNotificationEntity>,
    @InjectRepository(InAppNotificationRecipientEntity)
    private readonly recipients: Repository<InAppNotificationRecipientEntity>,
  ) {}

  async add(
    scopeKey: string,
    event: InAppNotificationEvent,
    occurredAt: Date,
    userIds: readonly string[],
  ): Promise<void> {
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
  }

  /** Newest first. */
  async listRows(
    scopeKey: string,
    userId: string,
    limit: number,
    before: Date | null,
  ): Promise<Record<string, unknown>[]> {
    const query = this.recipients
      .createQueryBuilder('r')
      .innerJoinAndSelect(InAppNotificationEntity, 'n', 'n.id = r.notification_id')
      .where('r.scope_key = :scopeKey AND r.user_id = :userId', { scopeKey, userId })
      .orderBy('r.occurred_at', 'DESC')
      .addOrderBy('r.notification_id', 'DESC')
      .limit(limit);

    if (before) {
      query.andWhere('r.occurred_at < :before', { before });
    }

    return await query.getRawMany<Record<string, unknown>>();
  }

  async countUnread(scopeKey: string, userId: string): Promise<number> {
    return await this.recipients.count({ where: { scopeKey, userId, readAt: IsNull() } });
  }

  async markAllRead(scopeKey: string, userId: string): Promise<void> {
    await this.recipients.update({ scopeKey, userId, readAt: IsNull() }, { readAt: new Date() });
  }

  async markRead(scopeKey: string, userId: string, ids: string[]): Promise<void> {
    await this.recipients.update(
      { scopeKey, userId, notificationId: In(ids), readAt: IsNull() },
      { readAt: new Date() },
    );
  }

  /** Returns the recipients of these notices. */
  async markReadForAll(
    scopeKey: string,
    ids: string[],
  ): Promise<Pick<InAppNotificationRecipientEntity, 'userId' | 'notificationId'>[]> {
    await this.recipients.update({ scopeKey, notificationId: In(ids), readAt: IsNull() }, { readAt: new Date() });

    return await this.recipients.find({
      where: { scopeKey, notificationId: In(ids) },
      select: { userId: true, notificationId: true },
    });
  }

  async remove(scopeKey: string, userId: string, ids: string[]): Promise<void> {
    await this.recipients.delete({ scopeKey, userId, notificationId: In(ids) });
  }

  async clear(scopeKey: string, userId: string): Promise<void> {
    await this.recipients.delete({ scopeKey, userId });
  }

  /** Remembers the resolution for problems that are stored after it. */
  async recordResolution(scopeKey: string, resolveKey: string, at: Date): Promise<void> {
    await this.notifications.query(
      `INSERT INTO in_app_notification_resolutions (scope_key, resolve_key, resolved_at) VALUES ($1, $2, $3)
         ON CONFLICT (scope_key, resolve_key)
         DO UPDATE SET resolved_at = GREATEST(in_app_notification_resolutions.resolved_at, EXCLUDED.resolved_at)`,
      [scopeKey, resolveKey, at],
    );
  }

  /** Resolves the open notices of this key and returns their ids. */
  async resolveOpen(scopeKey: string, resolveKey: string, at: Date): Promise<string[]> {
    const resolved = (await this.notifications.query(
      `UPDATE in_app_notifications SET resolved_at = $3
         WHERE scope_key = $1 AND resolve_key = $2 AND resolved_at IS NULL AND occurred_at <= $3
         RETURNING id`,
      [scopeKey, resolveKey, at],
    )) as unknown;

    return returnedIds(resolved);
  }

  /** Resolves one notice if a later resolution of its key is remembered, and returns its id. */
  async applyResolution(scopeKey: string, resolveKey: string, id: string, occurredAt: Date): Promise<string[]> {
    const resolved = (await this.notifications.query(
      `UPDATE in_app_notifications n SET resolved_at = r.resolved_at
       FROM in_app_notification_resolutions r
       WHERE n.id = $3 AND n.resolved_at IS NULL AND r.scope_key = $1 AND r.resolve_key = $2
         AND r.resolved_at >= $4
       RETURNING n.id`,
      [scopeKey, resolveKey, id, occurredAt],
    )) as unknown;

    return returnedIds(resolved);
  }

  /** Drops recipients before the date, and the notices and resolutions that nobody keeps any more. */
  async deleteBefore(cutoff: Date): Promise<void> {
    await this.recipients.delete({ occurredAt: LessThan(cutoff) });
    await this.notifications
      .createQueryBuilder()
      .delete()
      .where(
        'NOT EXISTS (SELECT 1 FROM in_app_notification_recipients r WHERE r.notification_id = in_app_notifications.id)',
      )
      .execute();
    await this.notifications.query(`DELETE FROM in_app_notification_resolutions WHERE resolved_at < $1`, [cutoff]);
  }

  /**
   * Keeps the newest notices of the user. Events are stored concurrently: rows another process is already trimming are
   * skipped instead of waited for (waiting for each other ended in deadlocks).
   */
  async trim(scopeKey: string, userId: string, keep: number): Promise<void> {
    await this.recipients.query(
      `DELETE FROM in_app_notification_recipients WHERE scope_key = $1 AND user_id = $2 AND notification_id IN (
           SELECT notification_id FROM in_app_notification_recipients
           WHERE scope_key = $1 AND user_id = $2 AND notification_id IN (
             SELECT notification_id FROM in_app_notification_recipients WHERE scope_key = $1 AND user_id = $2
             ORDER BY occurred_at DESC, notification_id DESC OFFSET $3
           )
           FOR UPDATE SKIP LOCKED
         )`,
      [scopeKey, userId, keep],
    );
  }
}
