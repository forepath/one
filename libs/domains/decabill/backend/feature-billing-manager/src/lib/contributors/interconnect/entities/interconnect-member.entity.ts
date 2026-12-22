import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

import type {
  InterconnectMemberKind,
  InterconnectMemberRole,
  InterconnectMemberStatus,
  InterconnectSyncStatus,
} from '../constants/interconnect.constants';

/**
 * Member of a network: a server (subscription item with Interconnect active) or an external WireGuard device. Only
 * public keys are stored: server keys are generated on the host, external keys in the browser.
 */
@Entity('billing_interconnect_members')
@Index('idx_billing_interconnect_members_network', ['networkId'])
@Index('idx_billing_interconnect_members_item', ['itemId'])
@Index('uq_billing_interconnect_members_network_item', ['networkId', 'itemId'], { unique: true })
@Index('uq_billing_interconnect_members_network_ipv4', ['networkId', 'ipv4Address'], { unique: true })
export class InterconnectMemberEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id', default: 'default' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'network_id' })
  networkId!: string;

  @Column({ type: 'varchar', length: 16, name: 'kind' })
  kind!: InterconnectMemberKind;

  @Column({ type: 'uuid', name: 'subscription_id', nullable: true })
  subscriptionId!: string | null;

  @Column({ type: 'uuid', name: 'item_id', nullable: true })
  itemId!: string | null;

  @Column({ type: 'varchar', length: 64, name: 'name' })
  name!: string;

  @Column({ type: 'varchar', length: 16, name: 'role', default: 'member' })
  role!: InterconnectMemberRole;

  @Column({ type: 'varchar', length: 15, name: 'ipv4_address' })
  ipv4Address!: string;

  @Column({ type: 'varchar', length: 39, name: 'ipv6_address', nullable: true })
  ipv6Address!: string | null;

  /** WireGuard public key (base64, 44 characters); null until the host reported it. */
  @Column({ type: 'varchar', length: 44, name: 'public_key', nullable: true })
  publicKey!: string | null;

  /** External members: optional fixed endpoint (host name or address) the servers connect to. */
  @Column({ type: 'varchar', length: 253, name: 'endpoint_host', nullable: true })
  endpointHost!: string | null;

  /** External members: listen port of the fixed endpoint. */
  @Column({ type: 'integer', name: 'listen_port', nullable: true })
  listenPort!: number | null;

  @Column({ type: 'varchar', length: 16, name: 'status', default: 'waiting' })
  status!: InterconnectMemberStatus;

  @Column({ type: 'varchar', length: 16, name: 'sync_status', default: 'pending' })
  syncStatus!: InterconnectSyncStatus;

  @Column({ type: 'varchar', length: 300, name: 'error', nullable: true })
  error!: string | null;

  @Column({ type: 'timestamp', name: 'last_synced_at', nullable: true })
  lastSyncedAt!: Date | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
