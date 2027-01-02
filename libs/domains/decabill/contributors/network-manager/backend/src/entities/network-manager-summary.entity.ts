import { Column, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm';

/** Cached Network Manager state of one service (collect job), for the add-on summary. */
@Entity('billing_network_manager_summaries')
export class NetworkManagerSummaryEntity {
  @PrimaryColumn({ type: 'uuid', name: 'item_id' })
  itemId!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id', default: 'default' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'subscription_id' })
  subscriptionId!: string;

  @Column({ type: 'boolean', name: 'tooling_installed', default: false })
  toolingInstalled!: boolean;

  /** Active firewall backend (`ufw`, `firewalld`, `nftables`) or null. */
  @Column({ type: 'varchar', length: 16, name: 'firewall_backend', nullable: true })
  firewallBackend!: string | null;

  @Column({ type: 'int', name: 'rule_count', default: 0 })
  ruleCount!: number;

  @Column({ type: 'int', name: 'interface_count', default: 0 })
  interfaceCount!: number;

  @Column({ type: 'boolean', name: 'docker_detected', default: false })
  dockerDetected!: boolean;

  @Column({ type: 'timestamp', name: 'last_collected_at' })
  lastCollectedAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
