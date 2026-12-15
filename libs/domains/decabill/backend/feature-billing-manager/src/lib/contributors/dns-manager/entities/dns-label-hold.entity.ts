import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';

import { DnsZoneEntity } from '../../../dns/entities/dns-zone.entity';
import { SubscriptionEntity } from '../../../entities/subscription.entity';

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

  @ManyToOne(() => DnsZoneEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'zone_id' })
  zone?: DnsZoneEntity;

  @Column({ type: 'varchar', length: 63, name: 'label' })
  label!: string;

  @Column({ type: 'uuid', name: 'subscription_id' })
  subscriptionId!: string;

  @ManyToOne(() => SubscriptionEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'subscription_id' })
  subscription?: SubscriptionEntity;

  @Column({ type: 'timestamptz', name: 'expires_at' })
  expiresAt!: Date;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
