import { Column, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm';

/**
 * Personal live-notification preferences of an account (Decabill only). One row per user and tenant; a missing row
 * means the defaults (customer events off).
 */
@Entity('billing_user_notification_preferences')
export class UserNotificationPreferenceEntity {
  @PrimaryColumn({ type: 'varchar', length: 64, name: 'tenant_id' })
  tenantId!: string;

  @PrimaryColumn({ type: 'uuid', name: 'user_id' })
  userId!: string;

  /** Admins / managers: receive live notifications about customers' services, payments and documents. */
  @Column({ type: 'boolean', name: 'customer_events', default: true })
  customerEvents!: boolean;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
