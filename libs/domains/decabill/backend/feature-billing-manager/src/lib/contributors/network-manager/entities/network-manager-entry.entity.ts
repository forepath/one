import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

export type NetworkManagerEntryKind = 'address' | 'route' | 'forwarding' | 'masquerade' | 'bond' | 'vlan';

/**
 * Bond, VLAN, address, route, forwarding or NAT entry managed by the Network Manager: the content of network.conf on
 * the host, applied after every boot by decabill-network.service.
 */
@Entity('billing_network_manager_entries')
@Index('idx_billing_network_manager_entries_item', ['itemId'])
@Index('idx_billing_network_manager_entries_owner', ['itemId', 'ownerModule'])
export class NetworkManagerEntryEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id', default: 'default' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'subscription_id' })
  subscriptionId!: string;

  @Column({ type: 'uuid', name: 'item_id' })
  itemId!: string;

  @Column({ type: 'varchar', length: 16, name: 'kind' })
  kind!: NetworkManagerEntryKind;

  @Column({ type: 'jsonb', name: 'spec' })
  spec!: Record<string, unknown>;

  /**
   * Module that owns the row (created through the internal module API, e.g. `interconnect`); null = created by the
   * customer or an admin. Owned rows cannot be removed through the Network Manager API.
   */
  @Column({ type: 'varchar', length: 64, name: 'owner_module', nullable: true })
  ownerModule!: string | null;

  /** Reference of the owning module (e.g. a link or member id). */
  @Column({ type: 'varchar', length: 128, name: 'owner_ref', nullable: true })
  ownerRef!: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
