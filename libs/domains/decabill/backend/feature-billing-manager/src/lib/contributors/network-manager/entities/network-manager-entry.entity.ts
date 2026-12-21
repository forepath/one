import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

export type NetworkManagerEntryKind = 'address' | 'route' | 'forwarding' | 'masquerade';

/**
 * Address, route, forwarding or NAT entry managed by the Network Manager: the content of network.conf on the host,
 * applied after every boot by decabill-network.service.
 */
@Entity('billing_network_manager_entries')
@Index('idx_billing_network_manager_entries_item', ['itemId'])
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

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
