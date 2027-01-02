import {
  type DnsZoneRecord,
  HOST_TABLES,
  type SubscriptionRecord,
} from '@forepath/decabill/backend/util-contributor-host';
import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';

/**
 * Short hold on a generated subdomain label: "Generate" in the DNS tab picks a free label and keeps it for one service
 * until it is claimed ("Add subdomain") or the hold expires. Nothing is created at the DNS provider for a hold.
 */
@Entity('billing_dns_label_holds')
@Index('uq_billing_dns_label_holds_zone_label', ['zoneId', 'label'], { unique: true })
@Index('idx_billing_dns_label_holds_subscription', ['subscriptionId'])
export class DnsLabelHoldEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id', default: 'default' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'zone_id' })
  zoneId!: string;

  @ManyToOne(HOST_TABLES.dnsZones, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'zone_id' })
  zone?: DnsZoneRecord;

  @Column({ type: 'varchar', length: 63, name: 'label' })
  label!: string;

  @Column({ type: 'uuid', name: 'subscription_id' })
  subscriptionId!: string;

  @ManyToOne(HOST_TABLES.subscriptions, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'subscription_id' })
  subscription?: SubscriptionRecord;

  @Column({ type: 'timestamptz', name: 'expires_at' })
  expiresAt!: Date;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
