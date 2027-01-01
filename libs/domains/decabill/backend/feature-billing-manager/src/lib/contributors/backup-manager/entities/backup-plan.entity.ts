import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

import { SubscriptionItemEntity } from '../../../entities/subscription-item.entity';
import type {
  BackupContents,
  BackupFullInterval,
  BackupMode,
  BackupRetention,
  BackupSchedule,
} from '../constants/backup-manager.constants';

import { BackupTargetEntity } from './backup-target.entity';

/** What of a service is backed up, when, where to and how long backups are kept. */
@Entity('billing_backup_plans')
@Index('IDX_billing_backup_plans_item', ['subscriptionItemId'])
@Index('IDX_billing_backup_plans_due', ['tenantId', 'enabled', 'nextRunAt'])
export class BackupPlanEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id', default: 'default' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'user_id' })
  userId!: string;

  @Column({ type: 'uuid', name: 'subscription_id' })
  subscriptionId!: string;

  @Column({ type: 'uuid', name: 'subscription_item_id' })
  subscriptionItemId!: string;

  @ManyToOne(() => SubscriptionItemEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'subscription_item_id' })
  subscriptionItem?: SubscriptionItemEntity;

  @Column({ type: 'varchar', length: 100, name: 'name' })
  name!: string;

  @Column({ type: 'boolean', name: 'enabled', default: true })
  enabled!: boolean;

  /** Null: the customer's default target, whichever that is when the plan runs. */
  @Column({ type: 'uuid', name: 'target_id', nullable: true })
  targetId!: string | null;

  @ManyToOne(() => BackupTargetEntity, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'target_id' })
  target?: BackupTargetEntity | null;

  @Column({ type: 'varchar', length: 16, name: 'mode', default: 'incremental' })
  mode!: BackupMode;

  @Column({ type: 'varchar', length: 16, name: 'full_interval', default: 'never' })
  fullInterval!: BackupFullInterval;

  @Column({ type: 'jsonb', name: 'schedule' })
  schedule!: BackupSchedule;

  @Column({ type: 'jsonb', name: 'contents' })
  contents!: BackupContents;

  @Column({ type: 'jsonb', name: 'retention' })
  retention!: BackupRetention;

  @Column({ type: 'boolean', name: 'stop_containers', default: false })
  stopContainers!: boolean;

  /** Pause containers for a consistent copy. Never together with `stopContainers`. */
  @Column({ type: 'boolean', name: 'pause_containers', default: false })
  pauseContainers!: boolean;

  /** Longest pause in seconds. */
  @Column({ type: 'smallint', name: 'max_pause_seconds', default: 60 })
  maxPauseSeconds!: number;

  @Column({ type: 'timestamptz', name: 'next_run_at', nullable: true })
  nextRunAt!: Date | null;

  /** Start of the current schedule (creation, switched on again): overdue backups count from here at the earliest. */
  @Column({ type: 'timestamptz', name: 'active_since', default: () => 'now()' })
  activeSince!: Date;

  /** Set once the overdue notification went out; cleared by the next usable backup. */
  @Column({ type: 'timestamptz', name: 'overdue_notified_at', nullable: true })
  overdueNotifiedAt!: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
