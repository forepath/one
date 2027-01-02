import { type DnsZoneRecord, HOST_TABLES } from '@forepath/decabill/backend/util-contributor-host';
import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';

/**
 * Record of an ended service that could not be removed from a customer's domain yet (provider down, credentials of the
 * customer's account rejected). Tried again by the background check, then left in place and reported.
 */
@Entity('billing_dns_record_cleanups')
@Index('uq_billing_dns_record_cleanups_record', ['zoneId', 'recordId'], { unique: true })
export class DnsRecordCleanupEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id', default: 'default' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'zone_id' })
  zoneId!: string;

  @ManyToOne(HOST_TABLES.dnsZones, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'zone_id' })
  zone?: DnsZoneRecord;

  @Column({ type: 'varchar', length: 128, name: 'record_id' })
  recordId!: string;

  @Column({ type: 'varchar', length: 16, name: 'record_type' })
  recordType!: string;

  @Column({ type: 'varchar', length: 253, name: 'name' })
  name!: string;

  /** Failed attempts so far. */
  @Column({ type: 'int', name: 'attempts', default: 1 })
  attempts!: number;

  @Column({ type: 'timestamptz', name: 'next_attempt_at' })
  nextAttemptAt!: Date;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}
