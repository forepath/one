import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

import { INTERCONNECT_BIGINT_TRANSFORMER } from '../constants/interconnect-columns.constants';

/** External BGP neighbor of a gateway (dynamic mode). The password is transit-only (relayed to the host once). */
@Entity('billing_interconnect_bgp_peers')
@Index('idx_billing_interconnect_bgp_peers_network', ['networkId'])
@Index('uq_billing_interconnect_bgp_peers_member_address', ['memberId', 'peerAddress'], { unique: true })
export class InterconnectBgpPeerEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id', default: 'default' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'network_id' })
  networkId!: string;

  /** Gateway member that speaks BGP to the neighbor. */
  @Column({ type: 'uuid', name: 'member_id' })
  memberId!: string;

  @Column({ type: 'varchar', length: 39, name: 'peer_address' })
  peerAddress!: string;

  @Column({ type: 'bigint', name: 'peer_asn', transformer: INTERCONNECT_BIGINT_TRANSFORMER })
  peerAsn!: number;

  @Column({ type: 'boolean', name: 'password_set', default: false })
  passwordSet!: boolean;

  @Column({ type: 'boolean', name: 'bfd', default: false })
  bfd!: boolean;

  @Column({ type: 'varchar', length: 64, name: 'description', default: '' })
  description!: string;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
