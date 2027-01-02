import type { DnsZoneCreator, DnsZoneKind, DnsZoneStatus } from '@forepath/decabill/backend/util-contributor-host';
import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

/**
 * DNS zone managed through a DNS provider. Platform zones belong to the operator (shared zones, the service hostname
 * zone); customer zones are a customer's own domain hosted at the operator's provider account.
 */
@Entity('billing_dns_zones')
@Index('uq_billing_dns_zones_tenant_name', ['tenantId', 'name'], { unique: true })
export class DnsZoneEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id', default: 'default' })
  tenantId!: string;

  /** Zone apex (lower case, punycode, no trailing dot). */
  @Column({ type: 'varchar', length: 253, name: 'name' })
  name!: string;

  @Column({ type: 'varchar', length: 16, name: 'kind' })
  kind!: DnsZoneKind;

  /** Registered DNS provider type (e.g. `cloudflare`). */
  @Column({ type: 'varchar', length: 64, name: 'provider_type' })
  providerType!: string;

  /** How the zone is referenced at the provider (e.g. Cloudflare zone id). */
  @Column({ type: 'varchar', length: 255, name: 'provider_zone_ref' })
  providerZoneRef!: string;

  @Column({ type: 'varchar', length: 16, name: 'status', default: 'active' })
  status!: DnsZoneStatus;

  @Column({ type: 'jsonb', name: 'nameservers', default: () => "'[]'::jsonb" })
  nameservers!: string[];

  /** Generated service hostnames (`<hostname>.<zone>`) live in this zone (at most one per tenant). */
  @Column({ type: 'boolean', name: 'is_service_hostname_zone', default: false })
  isServiceHostnameZone!: boolean;

  /** Plans may offer subdomains of this (platform) zone to the DNS Manager add-on. */
  @Column({ type: 'boolean', name: 'allow_customer_subdomains', default: false })
  allowCustomerSubdomains!: boolean;

  /** Customer zones: the customer that owns the domain. */
  @Column({ type: 'uuid', name: 'owner_user_id', nullable: true })
  ownerUserId!: string | null;

  /** Customer zones in the customer's own DNS account; null: the operator's provider account. */
  @Column({ type: 'uuid', name: 'customer_dns_account_id', nullable: true })
  customerDnsAccountId!: string | null;

  /** Created by Decabill at the provider (self-service): removed at the provider when the zone is deleted. */
  @Column({ type: 'boolean', name: 'created_at_provider', default: false })
  createdAtProvider!: boolean;

  /** Who added the zone; customers may only delete domains they added themselves. */
  @Column({ type: 'varchar', length: 16, name: 'created_by', default: 'admin' })
  createdBy!: DnsZoneCreator;

  /** First time the provider reported the zone as delegated (never delegated customer domains expire). */
  @Column({ type: 'timestamptz', name: 'activated_at', nullable: true })
  activatedAt!: Date | null;

  /** When the owner was told that the unused, never delegated domain is going to be removed. */
  @Column({ type: 'timestamptz', name: 'expiry_warned_at', nullable: true })
  expiryWarnedAt!: Date | null;

  @Column({ type: 'text', name: 'description', nullable: true })
  description!: string | null;

  @Column({ type: 'timestamptz', name: 'last_verified_at', nullable: true })
  lastVerifiedAt!: Date | null;

  /** Last comparison with the provider, also a failed one: failing domains never hold up the check of the others. */
  @Column({ type: 'timestamptz', name: 'last_checked_at', nullable: true })
  lastCheckedAt!: Date | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
