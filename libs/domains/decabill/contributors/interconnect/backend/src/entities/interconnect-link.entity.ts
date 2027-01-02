import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

import { INTERCONNECT_BIGINT_TRANSFORMER } from '../constants/interconnect-columns.constants';
import type {
  InterconnectLinkStatus,
  InterconnectTransport,
  InterconnectUnderlay,
} from '../types/interconnect-model.types';

/**
 * Point-to-point link between two members (one `dic-<8 hex>` interface on each server end). Peering links connect
 * gateways of two networks (`peeringId` set, `networkId` = network of side A). Pre-shared keys are never stored.
 */
@Entity('billing_interconnect_links')
@Index('idx_billing_interconnect_links_network', ['networkId'])
@Index('idx_billing_interconnect_links_member_a', ['memberAId'])
@Index('idx_billing_interconnect_links_member_b', ['memberBId'])
@Index('uq_billing_interconnect_links_pair', ['memberAId', 'memberBId'], { unique: true })
export class InterconnectLinkEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id', default: 'default' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'network_id' })
  networkId!: string;

  @Column({ type: 'uuid', name: 'peering_id', nullable: true })
  peeringId!: string | null;

  @Column({ type: 'uuid', name: 'member_a_id' })
  memberAId!: string;

  @Column({ type: 'uuid', name: 'member_b_id' })
  memberBId!: string;

  @Column({ type: 'varchar', length: 16, name: 'transport' })
  transport!: InterconnectTransport;

  @Column({ type: 'varchar', length: 8, name: 'underlay', default: 'public' })
  underlay!: InterconnectUnderlay;

  /** Underlay address of side A / B (null: unknown, e.g. a roaming external member). */
  @Column({ type: 'varchar', length: 253, name: 'endpoint_a', nullable: true })
  endpointA!: string | null;

  @Column({ type: 'varchar', length: 253, name: 'endpoint_b', nullable: true })
  endpointB!: string | null;

  /**
   * Underlay address the customer pinned for side A / B (an address of that server: public or in a detected private
   * network); null: chosen automatically. Overrides the underlay pin.
   */
  @Column({ type: 'varchar', length: 64, name: 'endpoint_pin_a', nullable: true })
  endpointPinA!: string | null;

  @Column({ type: 'varchar', length: 64, name: 'endpoint_pin_b', nullable: true })
  endpointPinB!: string | null;

  /** UDP port of the link on side A / B (WireGuard, VXLAN). */
  @Column({ type: 'integer', name: 'port_a', nullable: true })
  portA!: number | null;

  @Column({ type: 'integer', name: 'port_b', nullable: true })
  portB!: number | null;

  @Column({ type: 'varchar', length: 15, name: 'interface_name' })
  interfaceName!: string;

  @Column({ type: 'integer', name: 'vni', nullable: true })
  vni!: number | null;

  @Column({ type: 'bigint', name: 'gre_key', nullable: true, transformer: INTERCONNECT_BIGINT_TRANSFORMER })
  greKey!: number | null;

  @Column({ type: 'boolean', name: 'psk_enabled', default: false })
  pskEnabled!: boolean;

  /** The customer chose the transport / underlay of this link (the reconciler keeps it). */
  @Column({ type: 'boolean', name: 'transport_pinned', default: false })
  transportPinned!: boolean;

  @Column({ type: 'boolean', name: 'underlay_pinned', default: false })
  underlayPinned!: boolean;

  /**
   * Pre-shared key generation (bumped on every (re)build or rotation) and the generation each end applied. The key is
   * relayed once to both ends and never stored: an end behind the desired generation gets the current key (or a new
   * generation starts for both ends when the key is gone).
   */
  @Column({ type: 'integer', name: 'psk_generation', default: 0 })
  pskGeneration!: number;

  @Column({ type: 'integer', name: 'psk_applied_a', default: 0 })
  pskAppliedA!: number;

  @Column({ type: 'integer', name: 'psk_applied_b', default: 0 })
  pskAppliedB!: number;

  @Column({ type: 'varchar', length: 16, name: 'status', default: 'pending' })
  status!: InterconnectLinkStatus;

  @Column({ type: 'timestamp', name: 'last_handshake_at', nullable: true })
  lastHandshakeAt!: Date | null;

  @Column({ type: 'bigint', name: 'rx_bytes', default: 0, transformer: INTERCONNECT_BIGINT_TRANSFORMER })
  rxBytes!: number;

  @Column({ type: 'bigint', name: 'tx_bytes', default: 0, transformer: INTERCONNECT_BIGINT_TRANSFORMER })
  txBytes!: number;

  @Column({ type: 'timestamp', name: 'last_collected_at', nullable: true })
  lastCollectedAt!: Date | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
