import { type DnsZoneGrantRecord, HOST_TABLES } from '@forepath/decabill/backend/util-contributor-host';
import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';

/**
 * DNS record another add-on manages inside a grant (e.g. an application hostname of the Application Store). The record
 * itself lives at the DNS provider; this row only marks it: the DNS Manager lists it read-only and refuses changes,
 * the owner removes it through the module API. Rows go with their grant (released grants purge their records).
 */
@Entity('billing_dns_owned_records')
@Index('uq_billing_dns_owned_records_grant_record', ['grantId', 'recordId'], { unique: true })
@Index('idx_billing_dns_owned_records_owner', ['subscriptionId', 'ownerModule'])
export class DnsOwnedRecordEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id', default: 'default' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'subscription_id' })
  subscriptionId!: string;

  @Column({ type: 'uuid', name: 'item_id' })
  itemId!: string;

  @Column({ type: 'uuid', name: 'grant_id' })
  grantId!: string;

  @ManyToOne(HOST_TABLES.dnsZoneGrants, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'grant_id' })
  grant?: DnsZoneGrantRecord;

  /** Provider record id. */
  @Column({ type: 'varchar', length: 128, name: 'record_id' })
  recordId!: string;

  @Column({ type: 'varchar', length: 16, name: 'record_type' })
  recordType!: string;

  /** Absolute record name. */
  @Column({ type: 'varchar', length: 253, name: 'name' })
  name!: string;

  @Column({ type: 'varchar', length: 64, name: 'owner_module' })
  ownerModule!: string;

  @Column({ type: 'varchar', length: 128, name: 'owner_ref' })
  ownerRef!: string;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
