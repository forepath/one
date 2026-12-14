import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/** One value of a script add-on's metrics run (one row per series and run). Kept for the retention period. */
@Entity('billing_addon_metric_samples')
@Index('idx_billing_addon_metric_samples_addon_time', ['subscriptionAddonId', 'collectedAt'])
@Index('idx_billing_addon_metric_samples_time', ['collectedAt'])
export class AddonMetricSampleEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id', default: 'default' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'subscription_id' })
  subscriptionId!: string;

  @Column({ type: 'uuid', name: 'item_id' })
  itemId!: string;

  @Column({ type: 'uuid', name: 'subscription_addon_id' })
  subscriptionAddonId!: string;

  @Column({ type: 'varchar', length: 64, name: 'chart_key' })
  chartKey!: string;

  @Column({ type: 'varchar', length: 80, name: 'chart_title' })
  chartTitle!: string;

  @Column({ type: 'varchar', length: 32, name: 'unit' })
  unit!: string;

  @Column({ type: 'varchar', length: 64, name: 'series_key' })
  seriesKey!: string;

  @Column({ type: 'varchar', length: 80, name: 'series_label' })
  seriesLabel!: string;

  @Column({ type: 'double precision', name: 'value' })
  value!: number;

  @Column({ type: 'timestamptz', name: 'collected_at' })
  collectedAt!: Date;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
