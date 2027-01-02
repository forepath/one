import { ProvisioningStatus } from '@forepath/decabill/backend/util-contributor-host';
import { createAes256GcmTransformer, createJsonAes256GcmTransformer } from '@forepath/shared/backend';
import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

import { withLegacyScriptKeys } from '../utils/legacy-script-keys.utils';

import { ServiceTypeEntity } from './service-type.entity';
import { SubscriptionEntity } from './subscription.entity';

export { ProvisioningStatus };

export enum ServiceSuspensionSource {
  ADMIN = 'admin',
  DUNNING = 'dunning',
}

@Entity('billing_subscription_items')
export class SubscriptionItemEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'uuid', name: 'subscription_id' })
  subscriptionId!: string;

  @ManyToOne(() => SubscriptionEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'subscription_id' })
  subscription?: SubscriptionEntity;

  /** Null when the parent plan has no service type. */
  @Column({ type: 'uuid', name: 'service_type_id', nullable: true })
  serviceTypeId!: string | null;

  @ManyToOne(() => ServiceTypeEntity, { onDelete: 'RESTRICT', nullable: true })
  @JoinColumn({ name: 'service_type_id' })
  serviceType?: ServiceTypeEntity | null;

  /** Plan/config snapshot; encrypted at rest via AES-256-GCM. */
  @Column({
    type: 'text',
    name: 'config_snapshot',
    nullable: true,
    transformer: withLegacyScriptKeys(createJsonAes256GcmTransformer()),
  })
  configSnapshot!: Record<string, unknown>;

  @Column({ type: 'enum', enum: ProvisioningStatus, name: 'provisioning_status', default: ProvisioningStatus.PENDING })
  provisioningStatus!: ProvisioningStatus;

  @Column({ type: 'timestamp', nullable: true, name: 'provisioned_at' })
  provisionedAt?: Date;

  @Column({ type: 'varchar', length: 255, nullable: true, name: 'provider_reference' })
  providerReference?: string | null;

  /**
   * Customer cloud account the service runs in (null: platform infrastructure). Fixed at order time; all provider
   * calls of the item use that account's credentials (never the platform account).
   */
  @Column({ type: 'uuid', nullable: true, name: 'customer_cloud_account_id' })
  customerCloudAccountId?: string | null;

  /**
   * Set when the teardown could not delete the server in the customer's cloud account (invalid credentials after
   * retries): the subscription ended anyway and the server was left in the customer's cloud.
   */
  @Column({ type: 'timestamptz', nullable: true, name: 'left_in_customer_cloud_at' })
  leftInCustomerCloudAt?: Date | null;

  /** Failed teardown attempts against the customer cloud account (see `CUSTOMER_CLOUD_TEARDOWN_MAX_ATTEMPTS`). */
  @Column({ type: 'int', name: 'customer_cloud_teardown_attempts', default: 0 })
  customerCloudTeardownAttempts!: number;

  /** Failed deletions of the server on the platform's provider account after the service ended (0: none). */
  @Column({ type: 'int', name: 'teardown_attempts', default: 0 })
  teardownAttempts!: number;

  /** First failed deletion; null when none failed or the server is gone. */
  @Column({ type: 'timestamptz', nullable: true, name: 'teardown_failed_at' })
  teardownFailedAt?: Date | null;

  /** When the retry job tries the deletion again (null: not scheduled). */
  @Column({ type: 'timestamptz', nullable: true, name: 'teardown_next_at' })
  teardownNextAt?: Date | null;

  /** The provider's error of the last failed deletion; admins only. */
  @Column({ type: 'text', nullable: true, name: 'teardown_last_error' })
  teardownLastError?: string | null;

  /** Single-level subdomain for DNS (e.g. awesome-armadillo-abc12) used for hostname.baseDomain */
  @Column({ type: 'varchar', length: 128, nullable: true, name: 'hostname' })
  hostname?: string;

  /** DNS zone the hostname record lives in (null: legacy items, resolved from the deployment configuration). */
  @Column({ type: 'uuid', nullable: true, name: 'dns_zone_id' })
  dnsZoneId?: string | null;

  /** Provider record id of the hostname A record (deleted at teardown). */
  @Column({ type: 'varchar', length: 255, nullable: true, name: 'dns_record_ref' })
  dnsRecordRef?: string | null;

  /** Customer-defined label for the service in dashboards and lists. */
  @Column({ type: 'varchar', length: 255, nullable: true, name: 'display_name' })
  displayName?: string | null;

  /** Cached server info from provider (e.g. status, publicIp); no secrets, not encrypted */
  @Column({ type: 'jsonb', nullable: true, name: 'server_info_snapshot' })
  serverInfoSnapshot?: Record<string, unknown>;

  /**
   * SSH private key for server access; encrypted at rest via AES-256-GCM.
   * Exposed once via GET .../ssh-access-key; afterward sshAccessGrantedAt blocks re-fetch.
   */
  @Column({
    type: 'text',
    nullable: true,
    name: 'ssh_private_key',
    transformer: createAes256GcmTransformer(),
  })
  sshPrivateKey?: string;

  /**
   * SHA-256 fingerprint (`SHA256:<base64>`) of the server's SSH host key, pinned on the first successful connection
   * (trust on first use) and verified on every later one; encrypted at rest. Cleared when the item gets a new server
   * and by the admin reset (`POST /admin/billing/subscriptions/:subscriptionId/items/:itemId/actions/reset-ssh-host-key`).
   */
  @Column({
    type: 'text',
    nullable: true,
    name: 'ssh_host_key_fingerprint',
    transformer: createAes256GcmTransformer(),
  })
  sshHostKeyFingerprint?: string | null;

  /** Set when the customer successfully reveals the SSH private key (one-time). */
  @Column({ type: 'timestamptz', nullable: true, name: 'ssh_access_granted_at' })
  sshAccessGrantedAt?: Date;

  /**
   * Set while the service is suspended (by an admin or by dunning): customers cannot act on it, admins still can.
   * Servers are powered off on suspension; `suspensionState` restores the original power state on unsuspend.
   */
  @Column({ type: 'timestamptz', nullable: true, name: 'suspended_at' })
  suspendedAt?: Date | null;

  /** `admin` (manual, never lifted automatically) or `dunning` (lifted when the customer's dunning clears). */
  @Column({ type: 'varchar', length: 16, nullable: true, name: 'suspension_source' })
  suspensionSource?: ServiceSuspensionSource | null;

  /** Internal reason (admins only; customers see the cause, not the text). */
  @Column({ type: 'varchar', length: 500, nullable: true, name: 'suspension_reason' })
  suspensionReason?: string | null;

  @Column({ type: 'uuid', nullable: true, name: 'suspended_by_user_id' })
  suspendedByUserId?: string | null;

  /** Provider state captured on suspension (e.g. whether the server was running); no secrets. */
  @Column({ type: 'jsonb', nullable: true, name: 'suspension_state' })
  suspensionState?: Record<string, unknown> | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
