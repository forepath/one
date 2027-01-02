import type { DnsLabelMode } from '@forepath/decabill/backend/util-contributor-host';
import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';

import { ServicePlanEntity } from '../../entities/service-plan.entity';

import { DnsZoneEntity } from './dns-zone.entity';

/** A platform zone a plan offers to the DNS Manager add-on for subdomains, with its label mode. */
@Entity('billing_service_plan_dns_zones')
@Index('uq_billing_service_plan_dns_zones_plan_zone', ['planId', 'zoneId'], { unique: true })
export class ServicePlanDnsZoneEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id', default: 'default' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'plan_id' })
  planId!: string;

  @ManyToOne(() => ServicePlanEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'plan_id' })
  plan?: ServicePlanEntity;

  @Column({ type: 'uuid', name: 'zone_id' })
  zoneId!: string;

  @ManyToOne(() => DnsZoneEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'zone_id' })
  zone?: DnsZoneEntity;

  @Column({ type: 'varchar', length: 32, name: 'label_mode' })
  labelMode!: DnsLabelMode;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
