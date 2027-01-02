import type { DnsGrantAccess, DnsGrantScope } from '@forepath/decabill/backend/util-contributor-host';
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

import { SubscriptionEntity } from '../../entities/subscription.entity';

import { DnsZoneEntity } from './dns-zone.entity';

/**
 * Gives a service (subscription) access to a whole zone (`zone`) or to everything under one label of a platform
 * zone (`subdomain`), read-only or writable. Admins always have write access. A label belongs to one service; a whole
 * zone may be assigned to several services of the same customer.
 */
@Entity('billing_dns_zone_grants')
@Index('uq_billing_dns_zone_grants_subdomain', ['zoneId', 'label'], { unique: true, where: `"scope" = 'subdomain'` })
@Index('uq_billing_dns_zone_grants_zone_subscription', ['zoneId', 'subscriptionId'], {
  unique: true,
  where: `"scope" = 'zone'`,
})
@Index('idx_billing_dns_zone_grants_subscription', ['subscriptionId'])
export class DnsZoneGrantEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id', default: 'default' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'subscription_id' })
  subscriptionId!: string;

  @ManyToOne(() => SubscriptionEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'subscription_id' })
  subscription?: SubscriptionEntity;

  @Column({ type: 'uuid', name: 'zone_id' })
  zoneId!: string;

  @ManyToOne(() => DnsZoneEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'zone_id' })
  zone?: DnsZoneEntity;

  @Column({ type: 'varchar', length: 16, name: 'scope' })
  scope!: DnsGrantScope;

  /** Subdomain label (`scope = subdomain`); `@` for whole-zone grants (keeps the unique index meaningful). */
  @Column({ type: 'varchar', length: 63, name: 'label' })
  label!: string;

  @Column({ type: 'varchar', length: 8, name: 'access', default: 'write' })
  access!: DnsGrantAccess;

  /** `generated` / `custom` (subdomains) or `admin` / `customer` (who created the grant). */
  @Column({ type: 'varchar', length: 16, name: 'origin', default: 'admin' })
  origin!: string;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
