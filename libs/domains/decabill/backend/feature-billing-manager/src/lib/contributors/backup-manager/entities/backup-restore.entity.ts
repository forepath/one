import { Column, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';

import type { BackupErrorCode, BackupRestoreScope, BackupRestoreStatus } from '../constants/backup-manager.constants';

import { BackupRunEntity } from './backup-run.entity';

export interface BackupRestoreSelection {
  scope: BackupRestoreScope;
  /** Files: absolute paths; volumes and projects: names; dump: snapshot ids. */
  entries: string[];
  /** Files and dumps: write below this folder instead of the original place. */
  folder: string | null;
  /** Import the database exports instead of keeping the copied database files. */
  importDatabases: boolean;
  /** Replace projects and volumes that already exist on the destination server. */
  overwrite: boolean;
}

/** Restore of a backup onto the same or another service of the customer. */
@Entity('billing_backup_restores')
@Index('IDX_billing_backup_restores_user', ['tenantId', 'userId', 'queuedAt'])
@Index('IDX_billing_backup_restores_status', ['tenantId', 'status'])
export class BackupRestoreEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id', default: 'default' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'user_id' })
  userId!: string;

  @Column({ type: 'uuid', name: 'run_id' })
  runId!: string;

  @ManyToOne(() => BackupRunEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'run_id' })
  run?: BackupRunEntity;

  /** Destination service. */
  @Column({ type: 'uuid', name: 'subscription_id' })
  subscriptionId!: string;

  @Column({ type: 'uuid', name: 'subscription_item_id' })
  subscriptionItemId!: string;

  @Column({ type: 'varchar', length: 255, name: 'service_name' })
  serviceName!: string;

  @Column({ type: 'jsonb', name: 'selection' })
  selection!: BackupRestoreSelection;

  /** Backup of what the restore overwrites (null: nothing is overwritten, or skipped by the customer). */
  @Column({ type: 'uuid', name: 'safety_run_id', nullable: true })
  safetyRunId!: string | null;

  @Column({ type: 'varchar', length: 16, name: 'status', default: 'queued' })
  status!: BackupRestoreStatus;

  @Column({ type: 'jsonb', name: 'warnings', default: () => "'[]'" })
  warnings!: string[];

  @Column({ type: 'varchar', length: 64, name: 'error', nullable: true })
  error!: BackupErrorCode | null;

  @Column({ type: 'text', name: 'log', nullable: true })
  log!: string | null;

  @Column({ type: 'uuid', name: 'actor_user_id', nullable: true })
  actorUserId!: string | null;

  @Column({ type: 'timestamptz', name: 'queued_at', default: () => 'now()' })
  queuedAt!: Date;

  @Column({ type: 'timestamptz', name: 'started_at', nullable: true })
  startedAt!: Date | null;

  @Column({ type: 'timestamptz', name: 'finished_at', nullable: true })
  finishedAt!: Date | null;
}
