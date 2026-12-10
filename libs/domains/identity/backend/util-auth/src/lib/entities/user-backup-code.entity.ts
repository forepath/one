import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/**
 * One single-use 2FA backup code. Only a salted scrypt hash is stored; all codes of a generation share `batchId` and
 * `salt`, so checking a submitted code costs one key derivation. A rotation replaces the whole batch.
 */
@Entity('user_backup_codes')
@Index('IDX_user_backup_codes_user_id', ['userId'])
export class UserBackupCodeEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id', default: 'default' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'user_id' })
  userId!: string;

  @Column({ type: 'uuid', name: 'batch_id' })
  batchId!: string;

  /** Hex salt of the batch (scrypt). */
  @Column({ type: 'varchar', length: 64, name: 'salt' })
  salt!: string;

  /** Hex scrypt hash of the normalized code (no separator, uppercase). */
  @Column({ type: 'varchar', length: 128, name: 'code_hash' })
  codeHash!: string;

  @Column({ type: 'timestamp', name: 'used_at', nullable: true })
  usedAt?: Date | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
