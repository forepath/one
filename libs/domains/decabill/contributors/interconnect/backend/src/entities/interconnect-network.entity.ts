import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

import { INTERCONNECT_BIGINT_TRANSFORMER } from '../constants/interconnect-columns.constants';
import type {
  InterconnectNetworkMode,
  InterconnectPolicyDefault,
  InterconnectTransport,
} from '../types/interconnect-model.types';

/** Private network of a customer spanning several of their servers (and external devices). Free, capped by settings. */
@Entity('billing_interconnect_networks')
@Index('idx_billing_interconnect_networks_user', ['tenantId', 'userId'])
@Index('uq_billing_interconnect_networks_user_name', ['tenantId', 'userId', 'name'], { unique: true })
export class InterconnectNetworkEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id', default: 'default' })
  tenantId!: string;

  /** Owner (customer). */
  @Column({ type: 'uuid', name: 'user_id' })
  userId!: string;

  @Column({ type: 'varchar', length: 64, name: 'name' })
  name!: string;

  @Column({ type: 'varchar', length: 500, name: 'description', default: '' })
  description!: string;

  /** Overlay network (`10.200.3.0/24`). */
  @Column({ type: 'varchar', length: 43, name: 'ipv4_cidr' })
  ipv4Cidr!: string;

  /** IPv6 overlay (/64 of the tenant's ULA /48) or null. */
  @Column({ type: 'varchar', length: 43, name: 'ipv6_cidr', nullable: true })
  ipv6Cidr!: string | null;

  @Column({ type: 'varchar', length: 16, name: 'mode', default: 'static' })
  mode!: InterconnectNetworkMode;

  @Column({ type: 'varchar', length: 16, name: 'default_transport', default: 'wireguard' })
  defaultTransport!: InterconnectTransport;

  /** Overrides the per-transport MTU of every link. */
  @Column({ type: 'integer', name: 'mtu', nullable: true })
  mtu!: number | null;

  @Column({ type: 'varchar', length: 8, name: 'default_policy', default: 'allow' })
  defaultPolicy!: InterconnectPolicyDefault;

  /** Private ASN (dynamic mode). */
  @Column({ type: 'bigint', name: 'asn', nullable: true, transformer: INTERCONNECT_BIGINT_TRANSFORMER })
  asn!: number | null;

  @Column({ type: 'varchar', length: 15, name: 'ospf_area', default: '0.0.0.0' })
  ospfArea!: string;

  @Column({ type: 'boolean', name: 'bfd', default: false })
  bfd!: boolean;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
