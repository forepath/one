import { Column, CreateDateColumn, Entity, Index, PrimaryColumn } from 'typeorm';

import type { InAppNotificationDefaultMessage, InAppNotificationParamValue } from './in-app-notification.types';

/**
 * A stored in-app notification (server events only; the consoles' own feedback stays tab-local). Stored once per
 * event; the recipients and their read state live in {@link InAppNotificationRecipientEntity}.
 */
@Entity('in_app_notifications')
@Index('idx_in_app_notifications_scope_occurred', ['scopeKey', 'occurredAt'])
export class InAppNotificationEntity {
  /** The event id (shared by the live event, the stored copy and OS notifications). */
  @PrimaryColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'varchar', length: 128, name: 'scope_key' })
  scopeKey!: string;

  @Column({ type: 'varchar', length: 160, name: 'type' })
  type!: string;

  @Column({ type: 'varchar', length: 16, name: 'severity' })
  severity!: string;

  @Column({ type: 'varchar', length: 64, name: 'source' })
  source!: string;

  @Column({ type: 'jsonb', name: 'params', default: () => "'{}'::jsonb" })
  params!: Record<string, InAppNotificationParamValue>;

  @Column({ type: 'jsonb', name: 'default_message', nullable: true })
  defaultMessage!: InAppNotificationDefaultMessage | null;

  @Column({ type: 'timestamptz', name: 'occurred_at' })
  occurredAt!: Date;

  /** Problem events: `<code>:<target>`; cleared conditions resolve every open notification with this key. */
  @Column({ type: 'varchar', length: 200, name: 'resolve_key', nullable: true })
  resolveKey!: string | null;

  @Column({ type: 'timestamptz', name: 'resolved_at', nullable: true })
  resolvedAt!: Date | null;

  @CreateDateColumn({ type: 'timestamptz', name: 'created_at' })
  createdAt!: Date;
}

/** A recipient of a stored notification with its read state (resolved when the event was published). */
@Entity('in_app_notification_recipients')
@Index('idx_in_app_notification_recipients_user', ['scopeKey', 'userId', 'occurredAt'])
export class InAppNotificationRecipientEntity {
  @PrimaryColumn('uuid', { name: 'notification_id' })
  notificationId!: string;

  @PrimaryColumn('uuid', { name: 'user_id' })
  userId!: string;

  @Column({ type: 'varchar', length: 128, name: 'scope_key' })
  scopeKey!: string;

  /** Copy of the notification's time (ordering, retention and the per-user cap without a join). */
  @Column({ type: 'timestamptz', name: 'occurred_at' })
  occurredAt!: Date;

  @Column({ type: 'timestamptz', name: 'read_at', nullable: true })
  readAt!: Date | null;
}
