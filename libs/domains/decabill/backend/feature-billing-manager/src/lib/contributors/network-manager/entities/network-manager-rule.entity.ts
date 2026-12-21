import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

import type { NetworkFirewallRuleSpec } from '../utils/network-manager-validation.utils';

/**
 * Firewall rule created through the Network Manager (per backend). Only these rules can be removed through Decabill;
 * other rules of the host are listed read-only. For the nftables backend they are the content of the Decabill table.
 */
@Entity('billing_network_manager_rules')
@Index('idx_billing_network_manager_rules_item', ['itemId'])
export class NetworkManagerRuleEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id', default: 'default' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'subscription_id' })
  subscriptionId!: string;

  @Column({ type: 'uuid', name: 'item_id' })
  itemId!: string;

  @Column({ type: 'varchar', length: 16, name: 'backend' })
  backend!: string;

  @Column({ type: 'jsonb', name: 'spec' })
  spec!: NetworkFirewallRuleSpec;

  /** Allow rule of a protected port (SSH, node agent) created when the firewall was enabled: never removable. */
  @Column({ type: 'boolean', name: 'protected', default: false })
  isProtected!: boolean;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
