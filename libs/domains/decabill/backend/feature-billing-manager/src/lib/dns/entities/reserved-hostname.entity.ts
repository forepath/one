import { HOST_TABLES, type ServiceRecord } from '@forepath/decabill/backend/util-contributor-host';
import { Column, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';

/**
 * Tracks reserved subdomain hostnames (e.g. awesome-armadillo-abc12) in the hostname zone. Every service holds one
 * primary row (its own hostname, `ownerModule` null); add-on modules may lease further labels of the same zone for a
 * service (e.g. random web addresses of Application Store installations), with their owner and DNS record.
 * Single-level subdomains only (no dots) so SSL certificates can be issued for hostname.baseDomain.
 */
@Entity('billing_reserved_hostnames')
@Index('uq_billing_reserved_hostnames_primary_item', ['subscriptionItemId'], {
  unique: true,
  where: '"owner_module" IS NULL',
})
@Index('idx_billing_reserved_hostnames_owner', ['subscriptionItemId', 'ownerModule', 'ownerRef'])
export class ReservedHostnameEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'varchar', length: 128, name: 'hostname', unique: true })
  hostname!: string;

  @Column({ type: 'uuid', name: 'subscription_item_id' })
  subscriptionItemId!: string;

  @ManyToOne(HOST_TABLES.services, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'subscription_item_id' })
  subscriptionItem?: ServiceRecord;

  /** Add-on module that leased the label (null: the service's own hostname). */
  @Column({ type: 'varchar', length: 64, name: 'owner_module', nullable: true })
  ownerModule!: string | null;

  /** The module's reference (e.g. an installation id). */
  @Column({ type: 'varchar', length: 128, name: 'owner_ref', nullable: true })
  ownerRef!: string | null;

  /** Zone and provider record of a leased label's A record (null until published). */
  @Column({ type: 'uuid', name: 'dns_zone_id', nullable: true })
  dnsZoneId!: string | null;

  @Column({ type: 'varchar', length: 255, name: 'dns_record_ref', nullable: true })
  dnsRecordRef!: string | null;
}
