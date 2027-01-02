import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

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
