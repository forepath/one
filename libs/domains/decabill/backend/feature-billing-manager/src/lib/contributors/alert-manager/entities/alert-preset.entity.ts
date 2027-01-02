import type { AlertCondition, AlertSeverity } from '@forepath/decabill/backend/util-contributor-host';
import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

/** Rule of a preset. The id is stable, so services recognise a changed rule. */
export interface AlertPresetRule {
  id: string;
  name: string;
  severity: AlertSeverity;
  condition: AlertCondition;
  enabled: boolean;
  reminderMinutes: number | null;
  /** Null: the default channel of the customer. */
  channelIds: string[] | null;
}

/** Set of rules for several services. Without a user it is provided by the operator to every customer. */
@Entity('billing_alert_presets')
@Index('ix_billing_alert_presets_user', ['tenantId', 'userId'])
export class AlertPresetEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id', default: 'default' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'user_id', nullable: true })
  userId!: string | null;

  @Column({ type: 'varchar', length: 100, name: 'name' })
  name!: string;

  @Column({ type: 'varchar', length: 500, name: 'description', nullable: true })
  description!: string | null;

  @Column({ type: 'integer', name: 'version', default: 1 })
  version!: number;

  @Column({ type: 'jsonb', name: 'rules', default: () => "'[]'" })
  rules!: AlertPresetRule[];

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}

/** A preset in use on a service, with the version that was applied last. */
@Entity('billing_alert_preset_assignments')
@Index('uq_billing_alert_preset_assignments', ['presetId', 'subscriptionItemId'], { unique: true })
@Index('ix_billing_alert_preset_assignments_item', ['tenantId', 'subscriptionItemId'])
export class AlertPresetAssignmentEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id', default: 'default' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'preset_id' })
  presetId!: string;

  @Column({ type: 'uuid', name: 'user_id' })
  userId!: string;

  @Column({ type: 'uuid', name: 'subscription_id' })
  subscriptionId!: string;

  @Column({ type: 'uuid', name: 'subscription_item_id' })
  subscriptionItemId!: string;

  @Column({ type: 'integer', name: 'applied_version' })
  appliedVersion!: number;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}
