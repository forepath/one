import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

import type { InterconnectPeeringStatus } from '../constants/interconnect.constants';

/**
 * Peering of two networks (usually of two customers, always within one tenant). Created by side A as a single-use,
 * expiring invitation (only the SHA-256 hash of the token is stored); side B accepts with its network and gateway.
 * Each side lists the prefixes the other side may reach.
 */
@Entity('billing_interconnect_peerings')
@Index('idx_billing_interconnect_peerings_network_a', ['networkAId'])
@Index('idx_billing_interconnect_peerings_network_b', ['networkBId'])
@Index('uq_billing_interconnect_peerings_token_hash', ['tokenHash'], { unique: true })
export class InterconnectPeeringEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id', default: 'default' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'network_a_id' })
  networkAId!: string;

  @Column({ type: 'uuid', name: 'network_b_id', nullable: true })
  networkBId!: string | null;

  @Column({ type: 'uuid', name: 'gateway_a_member_id', nullable: true })
  gatewayAMemberId!: string | null;

  @Column({ type: 'uuid', name: 'gateway_b_member_id', nullable: true })
  gatewayBMemberId!: string | null;

  /** SHA-256 (hex) of the invitation token; cleared once the invitation was used. */
  @Column({ type: 'char', length: 64, name: 'token_hash', nullable: true })
  tokenHash!: string | null;

  @Column({ type: 'timestamp', name: 'expires_at', nullable: true })
  expiresAt!: Date | null;

  @Column({ type: 'varchar', length: 16, name: 'status', default: 'pending' })
  status!: InterconnectPeeringStatus;

  /** Prefixes of network A that network B may reach. */
  @Column({ type: 'jsonb', name: 'prefixes_a', default: () => "'[]'" })
  prefixesA!: string[];

  /** Prefixes of network B that network A may reach. */
  @Column({ type: 'jsonb', name: 'prefixes_b', default: () => "'[]'" })
  prefixesB!: string[];

  /**
   * Prefix change proposed by side A after the peering was accepted (awaits side B's confirmation; the effective
   * `prefixesA` stay until then). Null: no open proposal. Reductions take effect immediately and never wait.
   */
  @Column({ type: 'jsonb', name: 'pending_prefixes_a', nullable: true })
  pendingPrefixesA!: string[] | null;

  /** Prefix change proposed by side B (awaits side A's confirmation). */
  @Column({ type: 'jsonb', name: 'pending_prefixes_b', nullable: true })
  pendingPrefixesB!: string[] | null;

  @Column({ type: 'uuid', name: 'link_id', nullable: true })
  linkId!: string | null;

  @Column({ type: 'uuid', name: 'created_by_user_id' })
  createdByUserId!: string;

  @Column({ type: 'uuid', name: 'accepted_by_user_id', nullable: true })
  acceptedByUserId!: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
