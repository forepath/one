import { Column, Entity, Index, PrimaryColumn } from 'typeorm';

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
