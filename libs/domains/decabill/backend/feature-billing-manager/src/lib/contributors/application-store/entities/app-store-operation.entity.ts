import { createJsonAes256GcmTransformer } from '@forepath/shared/backend';
import { Column, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';

import type {
  AppInstallationStatusCode,
  AppOperationKind,
  AppOperationStatus,
} from '../constants/application-store.constants';
import type { SwarmOperationPlan, SwarmOperationProgress } from '../utils/app-store-swarm-operation.utils';

import { AppStoreInstallationEntity } from './app-store-installation.entity';

/**
 * Queued or finished change of an installation (install, update, reconfigure, redeploy, uninstall). Parameters hold
 * no secrets (target version, data policy); the log is a short, sanitized tail of the host output.
 */
@Entity('billing_app_store_operations')
@Index('idx_billing_app_store_operations_installation', ['installationId', 'queuedAt'])
@Index('idx_billing_app_store_operations_status', ['tenantId', 'status'])
@Index('uq_billing_app_store_operations_open', ['installationId'], {
  unique: true,
  where: `"swarm_id" IS NOT NULL AND "status" IN ('queued', 'waiting', 'running')`,
})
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

  /** Null in a swarm. */
  @Column({ type: 'uuid', name: 'subscription_item_id', nullable: true })
  subscriptionItemId!: string | null;

  @Column({ type: 'uuid', name: 'swarm_id', nullable: true })
  swarmId!: string | null;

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

  @Column({ type: 'varchar', length: 32, name: 'error_code', nullable: true })
  errorCode!: AppInstallationStatusCode | 'replaced' | null;

  /** Swarms: how far it is. A swarm works on its own, so an operation is a row of steps that any process continues. */
  @Column({ type: 'jsonb', name: 'progress', default: () => "'{}'" })
  progress!: SwarmOperationProgress;

  /** Swarms: what is being rolled out; the installation keeps the running version until it runs. Without: empty. */
  @Column({ type: 'text', name: 'planned', nullable: true, transformer: createJsonAes256GcmTransformer() })
  planned!: SwarmOperationPlan | null;

  /** Swarms: the process that works on it. */
  @Column({ type: 'uuid', name: 'lease_token', nullable: true })
  leaseToken!: string | null;

  @Column({ type: 'timestamptz', name: 'leased_until', nullable: true })
  leasedUntil!: Date | null;

  @Column({ type: 'text', name: 'log', nullable: true })
  log!: string | null;

  @Column({ type: 'timestamptz', name: 'queued_at', default: () => 'now()' })
  queuedAt!: Date;

  @Column({ type: 'timestamptz', name: 'started_at', nullable: true })
  startedAt!: Date | null;

  @Column({ type: 'timestamptz', name: 'finished_at', nullable: true })
  finishedAt!: Date | null;
}
