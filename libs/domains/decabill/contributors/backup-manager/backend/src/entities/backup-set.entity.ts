import { createAes256GcmTransformer } from '@shared/backend/util-crypto';
import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';

import { BackupTargetEntity } from './backup-target.entity';

/**
 * One independent backup set (an encrypted repository folder on a target). Incremental backups of a plan share a
 * set; a full backup starts its own. Belongs to the customer, not to the service: it stays when the service ends.
 */
@Entity('billing_backup_sets')
@Index('IDX_billing_backup_sets_item', ['tenantId', 'subscriptionItemId'])
@Index('IDX_billing_backup_sets_target', ['targetId'])
export class BackupSetEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id', default: 'default' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'user_id' })
  userId!: string;

  @Column({ type: 'uuid', name: 'target_id' })
  targetId!: string;

  @ManyToOne(() => BackupTargetEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'target_id' })
  target?: BackupTargetEntity;

  /** The backed-up service; no foreign key, the service may be gone. */
  @Column({ type: 'uuid', name: 'subscription_item_id' })
  subscriptionItemId!: string;

  /** Null: safety backups made before a restore. */
  @Column({ type: 'uuid', name: 'plan_id', nullable: true })
  planId!: string | null;

  /** Folder below the target's own path. */
  @Column({ type: 'varchar', length: 255, name: 'path' })
  path!: string;

  /** Encryption password (the same for all sets of a service). Encrypted at rest (AES-256-GCM). */
  @Column({ type: 'text', name: 'password', transformer: createAes256GcmTransformer() })
  password!: string;

  /** The repository exists on the target: from then on a missing one is an error, not a first run. */
  @Column({ type: 'boolean', name: 'initialized', default: false })
  initialized!: boolean;

  /** Retired sets get no new backups and are removed from the target with their last backup. */
  @Column({ type: 'boolean', name: 'retired', default: false })
  retired!: boolean;

  @Column({ type: 'timestamptz', name: 'last_check_at', nullable: true })
  lastCheckAt!: Date | null;

  /** Detached host run that is removing snapshots of this set right now, and the service it runs on. */
  @Column({ type: 'uuid', name: 'cleanup_run_id', nullable: true })
  cleanupRunId!: string | null;

  @Column({ type: 'uuid', name: 'cleanup_item_id', nullable: true })
  cleanupItemId!: string | null;

  /** Start of the running (or last failed) removal: failed ones are tried again after a pause. */
  @Column({ type: 'timestamptz', name: 'cleanup_at', nullable: true })
  cleanupAt!: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}
