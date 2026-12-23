import { Column, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';

import type { AppOperationKind, AppOperationStatus } from '../constants/application-store.constants';

import { AppStoreInstallationEntity } from './app-store-installation.entity';

/**
 * Queued or finished change of an installation (install, update, reconfigure, redeploy, uninstall). Parameters hold
 * no secrets (target version, data policy); the log is a short, sanitized tail of the host output.
 */
@Entity('billing_app_store_operations')
@Index('idx_billing_app_store_operations_installation', ['installationId', 'queuedAt'])
@Index('idx_billing_app_store_operations_status', ['tenantId', 'status'])
export class AppStoreOperationEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id', default: 'default' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'installation_id' })
  installationId!: string;

  @ManyToOne(() => AppStoreInstallationEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'installation_id' })
  installation?: AppStoreInstallationEntity;

  @Column({ type: 'uuid', name: 'subscription_item_id' })
  subscriptionItemId!: string;

  @Column({ type: 'varchar', length: 16, name: 'kind' })
  kind!: AppOperationKind;

  @Column({ type: 'varchar', length: 16, name: 'status', default: 'queued' })
  status!: AppOperationStatus;

  @Column({ type: 'jsonb', name: 'params', default: () => "'{}'" })
  params!: { targetVersion?: string; deleteData?: boolean; pull?: boolean };

  @Column({ type: 'uuid', name: 'actor_user_id', nullable: true })
  actorUserId!: string | null;

  @Column({ type: 'boolean', name: 'as_admin', default: false })
  asAdmin!: boolean;

  @Column({ type: 'varchar', length: 2000, name: 'error', nullable: true })
  error!: string | null;

  @Column({ type: 'text', name: 'log', nullable: true })
  log!: string | null;

  @Column({ type: 'timestamptz', name: 'queued_at', default: () => 'now()' })
  queuedAt!: Date;

  @Column({ type: 'timestamptz', name: 'started_at', nullable: true })
  startedAt!: Date | null;

  @Column({ type: 'timestamptz', name: 'finished_at', nullable: true })
  finishedAt!: Date | null;
}
