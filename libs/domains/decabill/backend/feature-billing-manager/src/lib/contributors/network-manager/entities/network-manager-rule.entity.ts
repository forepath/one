import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

import type { NetworkFirewallRuleSpec } from '../utils/network-manager-validation.utils';

/**
 * Firewall rule created through the Network Manager (per backend). Only these rules can be removed through Decabill;
 * other rules of the host are listed read-only. For the nftables backend they are the content of the Decabill table.
 */
@Entity('billing_network_manager_rules')
@Index('idx_billing_network_manager_rules_item', ['itemId'])
@Index('idx_billing_network_manager_rules_owner', ['itemId', 'ownerModule'])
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

  /**
   * Module that owns the row (created through the internal module API, e.g. `interconnect`); null = created by the
   * customer or an admin. Owned rows cannot be removed through the Network Manager API.
   */
  @Column({ type: 'varchar', length: 64, name: 'owner_module', nullable: true })
  ownerModule!: string | null;

  /** Reference of the owning module (e.g. a link or member id). */
  @Column({ type: 'varchar', length: 128, name: 'owner_ref', nullable: true })
  ownerRef!: string | null;

  /** Preset assignment the rule belongs to (changed only through the preset); null = own rule of the service. */
  @Column({ type: 'uuid', name: 'preset_assignment_id', nullable: true })
  presetAssignmentId!: string | null;

  /** Id of the rule inside the preset. */
  @Column({ type: 'uuid', name: 'preset_rule_id', nullable: true })
  presetRuleId!: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
