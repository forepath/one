import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

import type { InterconnectSubnetSource } from '../constants/interconnect.constants';

/** Subnet a member (gateway) announces into the network (manual or a detected private subnet of the host). */
@Entity('billing_interconnect_subnets')
@Index('idx_billing_interconnect_subnets_network', ['networkId'])
@Index('uq_billing_interconnect_subnets_member_cidr', ['memberId', 'cidr'], { unique: true })
export class InterconnectSubnetEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id', default: 'default' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'network_id' })
  networkId!: string;

  @Column({ type: 'uuid', name: 'member_id' })
  memberId!: string;

  @Column({ type: 'varchar', length: 43, name: 'cidr' })
  cidr!: string;

  @Column({ type: 'integer', name: 'metric', default: 100 })
  metric!: number;

  @Column({ type: 'varchar', length: 16, name: 'source', default: 'manual' })
  source!: InterconnectSubnetSource;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
