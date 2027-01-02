import { HOST_TABLES, type ServiceRecord } from '@forepath/decabill/backend/util-contributor-host';
import type { WebRoute } from '@forepath/decabill/shared/util-app-store';
import { createAes256GcmTransformer, createJsonAes256GcmTransformer } from '@shared/backend/util-crypto';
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

import type { WebEntryServer, AppInstallationBindings } from '../types/app-store-installation.types';
import type { AppInstallationStatus, AppInstallationStatusCode } from '../types/application-store.types';

/**
 * Application installed from the store on one service (a Container Manager compose project owned by the store,
 * `as-<name>`) or in a swarm (a stack of that name; `swarmId` instead of the service). Values (customer input, generated secrets), outputs and the rendered files are encrypted at rest
 * (AES-256-GCM); the previous render is kept for an automatic rollback of failed updates.
 */
@Entity('billing_app_store_installations')
@Index('uq_billing_app_store_installations_item_name', ['subscriptionItemId', 'name'], { unique: true })
@Index('uq_billing_app_store_installations_swarm_name', ['swarmId', 'name'], { unique: true })
@Index('idx_billing_app_store_installations_subscription', ['subscriptionId'])
@Index('idx_billing_app_store_installations_user', ['userId'])
export class AppStoreInstallationEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id', default: 'default' })
  tenantId!: string;

  /** Null in a swarm. */
  @Column({ type: 'uuid', name: 'subscription_id', nullable: true })
  subscriptionId!: string | null;

  /** Null in a swarm. */
  @Column({ type: 'uuid', name: 'subscription_item_id', nullable: true })
  subscriptionItemId!: string | null;

  /** Swarm of the Containers add-on; null on a server. */
  @Column({ type: 'uuid', name: 'swarm_id', nullable: true })
  swarmId!: string | null;

  @ManyToOne(HOST_TABLES.services, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'subscription_item_id' })
  subscriptionItem?: ServiceRecord;

  /** Owner of the subscription (customer). */
  @Column({ type: 'uuid', name: 'user_id' })
  userId!: string;

  @Column({ type: 'uuid', name: 'repository_id', nullable: true })
  repositoryId!: string | null;

  @Column({ type: 'varchar', length: 64, name: 'repository_name' })
  repositoryName!: string;

  @Column({ type: 'varchar', length: 64, name: 'app' })
  app!: string;

  @Column({ type: 'varchar', length: 64, name: 'version' })
  version!: string;

  @Column({ type: 'varchar', length: 64, name: 'app_version' })
  appVersion!: string;

  /** Installation name (unique per service). */
  @Column({ type: 'varchar', length: 41, name: 'name' })
  name!: string;

  /** Compose project (`as-<name>`). */
  @Column({ type: 'varchar', length: 63, name: 'project' })
  project!: string;

  @Column({ type: 'varchar', length: 16, name: 'role', default: 'app' })
  role!: 'app' | 'ingress';

  @Column({ type: 'varchar', length: 16, name: 'status', default: 'queued' })
  status!: AppInstallationStatus;

  @Column({ type: 'varchar', length: 500, name: 'status_message', nullable: true })
  statusMessage!: string | null;

  /** Reason for the status (swarms). */
  @Column({ type: 'varchar', length: 32, name: 'status_code', nullable: true })
  statusCode!: AppInstallationStatusCode | null;

  /** Web addresses of the running version, for its gateway on the swarm's entry server. */
  @Column({ type: 'jsonb', name: 'routes', default: () => "'[]'" })
  routes!: WebRoute[];

  /** Entry server its DNS records and random addresses belong to; null: it has none. */
  @Column({ type: 'jsonb', name: 'web_server', nullable: true })
  webServer!: WebEntryServer | null;

  /** Hash of its web gateway on every server that has one, by service. */
  @Column({ type: 'jsonb', name: 'gateways', default: () => "'{}'" })
  gateways!: Record<string, string>;

  /** Why its web addresses do not work; the other applications of the swarm are not concerned. */
  @Column({ type: 'varchar', length: 500, name: 'web_error', nullable: true })
  webError!: string | null;

  /** Values the customer entered. */
  @Column({ type: 'text', name: 'user_values', transformer: createJsonAes256GcmTransformer() })
  userValues!: Record<string, string>;

  /** Every resolved env value (generated secrets included) of the last render. */
  @Column({ type: 'text', name: 'values', nullable: true, transformer: createJsonAes256GcmTransformer() })
  values!: Record<string, string> | null;

  @Column({ type: 'text', name: 'outputs', nullable: true, transformer: createJsonAes256GcmTransformer() })
  outputs!: Array<{ key: string; value: string; secret: boolean }> | null;

  @Column({ type: 'jsonb', name: 'bindings' })
  bindings!: AppInstallationBindings;

  /** Generated keys to create anew on the next render. */
  @Column({ type: 'jsonb', name: 'regenerate', default: () => "'[]'" })
  regenerate!: string[];

  @Column({ type: 'text', name: 'compose_yaml', nullable: true, transformer: createAes256GcmTransformer() })
  composeYaml!: string | null;

  @Column({ type: 'text', name: 'env_file', nullable: true, transformer: createAes256GcmTransformer() })
  envFile!: string | null;

  @Column({ type: 'varchar', length: 64, name: 'previous_version', nullable: true })
  previousVersion!: string | null;

  @Column({ type: 'text', name: 'previous_compose_yaml', nullable: true, transformer: createAes256GcmTransformer() })
  previousComposeYaml!: string | null;

  @Column({ type: 'text', name: 'previous_env_file', nullable: true, transformer: createAes256GcmTransformer() })
  previousEnvFile!: string | null;

  @Column({ type: 'text', name: 'previous_values', nullable: true, transformer: createJsonAes256GcmTransformer() })
  previousValues!: Record<string, string> | null;

  /** Set when the publisher took the installed version down (installation keeps running, flagged). */
  @Column({ type: 'varchar', length: 500, name: 'takedown_reason', nullable: true })
  takedownReason!: string | null;

  @Column({ type: 'integer', name: 'running_count', default: 0 })
  runningCount!: number;

  @Column({ type: 'integer', name: 'container_count', default: 0 })
  containerCount!: number;

  @Column({ type: 'timestamptz', name: 'last_deployed_at', nullable: true })
  lastDeployedAt!: Date | null;

  @Column({ type: 'timestamptz', name: 'last_checked_at', nullable: true })
  lastCheckedAt!: Date | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
