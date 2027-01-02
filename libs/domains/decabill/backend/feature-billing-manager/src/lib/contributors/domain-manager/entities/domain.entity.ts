import type { RegistrarDsRecord } from '@forepath/decabill/backend/util-contributor-host';
import { createAes256GcmTransformer } from '@forepath/shared/backend';
import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

import type {
  DomainAction,
  DomainNameserverMode,
  DomainStatus,
  DomainZoneState,
} from '../constants/domain-manager.constants';

/** A domain of a customer at a registrar. It belongs to exactly one subscription. */
@Entity('billing_domains')
@Index('uq_billing_domains_name', ['tenantId', 'name'], { unique: true, where: `"status" <> 'ended'` })
@Index('uq_billing_domains_subscription', ['subscriptionId'], { unique: true })
@Index('ix_billing_domains_user', ['tenantId', 'userId'])
export class DomainEntity {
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

  /** Lower case, punycode, without a trailing dot. */
  @Column({ type: 'varchar', length: 253, name: 'name' })
  name!: string;

  @Column({ type: 'varchar', length: 63, name: 'tld' })
  tld!: string;

  @Column({ type: 'varchar', length: 64, name: 'provider_id' })
  providerId!: string;

  /** Set when the domain is in the customer's own registrar account. */
  @Column({ type: 'uuid', name: 'customer_cloud_account_id', nullable: true })
  customerCloudAccountId!: string | null;

  @Column({ type: 'varchar', length: 16, name: 'action' })
  action!: DomainAction;

  @Column({ type: 'varchar', length: 20, name: 'status', default: 'ordered' })
  status!: DomainStatus;

  /** Stable reason of the last refusal or problem (see `RegistrarError.code`). */
  @Column({ type: 'varchar', length: 40, name: 'error_code', nullable: true })
  errorCode!: string | null;

  /** The domain was in the account at least once: a lookup that finds nothing then means it left. */
  @Column({ type: 'timestamptz', name: 'activated_at', nullable: true })
  activatedAt!: Date | null;

  @Column({ type: 'timestamptz', name: 'expires_at', nullable: true })
  expiresAt!: Date | null;

  @Column({ type: 'uuid', name: 'owner_contact_id', nullable: true })
  ownerContactId!: string | null;

  @Column({ type: 'uuid', name: 'admin_contact_id', nullable: true })
  adminContactId!: string | null;

  @Column({ type: 'uuid', name: 'tech_contact_id', nullable: true })
  techContactId!: string | null;

  @Column({ type: 'uuid', name: 'billing_contact_id', nullable: true })
  billingContactId!: string | null;

  @Column({ type: 'varchar', length: 16, name: 'nameserver_mode', default: 'zone' })
  nameserverMode!: DomainNameserverMode;

  @Column({ type: 'jsonb', name: 'nameservers', default: () => "'[]'::jsonb" })
  nameservers!: string[];

  @Column({ type: 'uuid', name: 'dns_zone_id', nullable: true })
  dnsZoneId!: string | null;

  @Column({ type: 'uuid', name: 'customer_dns_account_id', nullable: true })
  customerDnsAccountId!: string | null;

  @Column({ type: 'varchar', length: 16, name: 'zone_state', default: 'pending' })
  zoneState!: DomainZoneState;

  @Column({ type: 'boolean', name: 'transfer_lock', nullable: true })
  transferLock!: boolean | null;

  @Column({ type: 'boolean', name: 'privacy', nullable: true })
  privacy!: boolean | null;

  @Column({ type: 'boolean', name: 'auto_renew', nullable: true })
  autoRenew!: boolean | null;

  @Column({ type: 'jsonb', name: 'ds_records', default: () => "'[]'::jsonb" })
  dsRecords!: RegistrarDsRecord[];

  @Column({ type: 'boolean', name: 'owner_verification_pending', default: false })
  ownerVerificationPending!: boolean;

  /** Transfer code of an incoming transfer; removed as soon as the registrar accepted or refused it. */
  @Column({ type: 'text', name: 'auth_code', nullable: true, transformer: createAes256GcmTransformer() })
  authCode!: string | null;

  /** Expiry date the last renewal led to: what the next subscription period is paid with. */
  @Column({ type: 'timestamptz', name: 'renewed_until', nullable: true })
  renewedUntil!: Date | null;

  @Column({ type: 'timestamptz', name: 'renewed_at', nullable: true })
  renewedAt!: Date | null;

  /** Contract over: nothing is renewed or changed anymore, the domain runs until it expires. */
  @Column({ type: 'timestamptz', name: 'contract_ended_at', nullable: true })
  contractEndedAt!: Date | null;

  /** Expiry date the customer was told that the domain is not renewed for. */
  @Column({ type: 'timestamptz', name: 'expiry_notified_for', nullable: true })
  expiryNotifiedFor!: Date | null;

  /** First lookup that did not find an active domain in the account anymore. */
  @Column({ type: 'timestamptz', name: 'missing_since', nullable: true })
  missingSince!: Date | null;

  /** Next time the background job looks at the domain. */
  @Column({ type: 'timestamptz', name: 'next_check_at', default: () => 'now()' })
  nextCheckAt!: Date;

  @Column({ type: 'timestamptz', name: 'last_synced_at', nullable: true })
  lastSyncedAt!: Date | null;

  /** While set, another process works on the domain. */
  @Column({ type: 'timestamptz', name: 'locked_until', nullable: true })
  lockedUntil!: Date | null;

  @Column({ type: 'timestamptz', name: 'ended_at', nullable: true })
  endedAt!: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
