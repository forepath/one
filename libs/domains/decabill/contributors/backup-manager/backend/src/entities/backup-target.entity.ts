import { createJsonAes256GcmTransformer } from '@shared/backend/util-crypto';
import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

import type { BackupErrorCode, BackupTargetStatus, BackupTargetType } from '../types/backup-model.types';
import type { BackupTargetConfig, BackupTargetCredentials } from '../types/backup-targets.types';

/** Storage of a customer that backups are written to. Every customer has at most one default target. */
@Entity('billing_backup_targets')
@Index('IDX_billing_backup_targets_user', ['tenantId', 'userId'])
export class BackupTargetEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id', default: 'default' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'user_id' })
  userId!: string;

  @Column({ type: 'varchar', length: 100, name: 'name' })
  name!: string;

  @Column({ type: 'varchar', length: 16, name: 'type' })
  type!: BackupTargetType;

  @Column({ type: 'jsonb', name: 'config', default: () => "'{}'" })
  config!: BackupTargetConfig;

  /** Write-only, never returned. Encrypted at rest (AES-256-GCM). */
  @Column({ type: 'text', name: 'credentials', transformer: createJsonAes256GcmTransformer() })
  credentials!: BackupTargetCredentials;

  @Column({ type: 'boolean', name: 'is_default', default: false })
  isDefault!: boolean;

  @Column({ type: 'varchar', length: 16, name: 'status', default: 'unverified' })
  status!: BackupTargetStatus;

  @Column({ type: 'timestamptz', name: 'last_verified_at', nullable: true })
  lastVerifiedAt!: Date | null;

  @Column({ type: 'varchar', length: 64, name: 'last_error', nullable: true })
  lastError!: BackupErrorCode | null;

  @Column({ type: 'uuid', name: 'created_by_user_id', nullable: true })
  createdByUserId!: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
