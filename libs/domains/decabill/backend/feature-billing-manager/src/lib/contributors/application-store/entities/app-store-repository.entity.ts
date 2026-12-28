import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

import type { AppRepositoryStatus } from '../constants/application-store.constants';

/**
 * Template repository of a tenant: the default one (URL, ref and keys from the settings) and the ones admins add.
 * Only an index signed with one of the repository's public keys is accepted; the verified index is cached here and
 * kept when a later fetch fails. Public keys are not secret; nothing secret is stored.
 */
@Entity('billing_app_store_repositories')
@Index('uq_billing_app_store_repositories_tenant_name', ['tenantId', 'name'], { unique: true })
export class AppStoreRepositoryEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id', default: 'default' })
  tenantId!: string;

  @Column({ type: 'varchar', length: 64, name: 'name' })
  name!: string;

  @Column({ type: 'varchar', length: 512, name: 'url' })
  url!: string;

  @Column({ type: 'varchar', length: 128, name: 'ref' })
  ref!: string;

  /** Ed25519 public keys (PEM) the index must be signed with. */
  @Column({ type: 'text', name: 'public_keys', default: '' })
  publicKeys!: string;

  /** Trusted repositories may waive lint rules with a reason (`exceptions`); the default one is trusted. */
  @Column({ type: 'boolean', name: 'trusted', default: false })
  trusted!: boolean;

  /** The default repository (URL, ref and keys follow the settings). */
  @Column({ type: 'boolean', name: 'is_default', default: false })
  isDefault!: boolean;

  @Column({ type: 'boolean', name: 'enabled', default: true })
  enabled!: boolean;

  /** Lists the repository's apps publicly (`GET /contributor/addon/application-store/public-apps`), e.g. for a website. Only the official repository is listed by default. */
  @Column({ type: 'boolean', name: 'public_listing', default: false })
  publicListing!: boolean;

  /** App names listed publicly; null: every app of the repository. */
  @Column({ type: 'jsonb', name: 'public_apps', nullable: true })
  publicApps!: string[] | null;

  @Column({ type: 'varchar', length: 16, name: 'status', default: 'pending' })
  status!: AppRepositoryStatus;

  @Column({ type: 'text', name: 'error', nullable: true })
  error!: string | null;

  /** Hash of URL, ref and keys the cache belongs to (a changed source never serves the old cache). */
  @Column({ type: 'varchar', length: 64, name: 'source_hash', nullable: true })
  sourceHash!: string | null;

  /** Verified index (parsed). */
  @Column({ type: 'jsonb', name: 'index', nullable: true })
  index!: Record<string, unknown> | null;

  @Column({ type: 'varchar', length: 64, name: 'index_digest', nullable: true })
  indexDigest!: string | null;

  @Column({ type: 'timestamptz', name: 'generated_at', nullable: true })
  generatedAt!: Date | null;

  @Column({ type: 'varchar', length: 64, name: 'resolved_commit', nullable: true })
  resolvedCommit!: string | null;

  /** Fingerprint of the key that signed the cached index. */
  @Column({ type: 'varchar', length: 64, name: 'key_fingerprint', nullable: true })
  keyFingerprint!: string | null;

  /** `ssh` or `https`: how the last successful fetch reached the repository. */
  @Column({ type: 'varchar', length: 8, name: 'transport', nullable: true })
  transport!: string | null;

  @Column({ type: 'timestamptz', name: 'last_attempt_at', nullable: true })
  lastAttemptAt!: Date | null;

  @Column({ type: 'timestamptz', name: 'last_success_at', nullable: true })
  lastSuccessAt!: Date | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
