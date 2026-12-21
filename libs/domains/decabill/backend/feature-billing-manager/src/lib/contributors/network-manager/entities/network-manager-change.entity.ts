import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

/**
 * `pending`: being applied; `applied`: confirmed through a new connection; `rollback_pending`: not confirmed, the host
 * rolls back by itself; `rolled_back`: the host restored the previous state; `failed`: the change did not apply.
 */
export type NetworkManagerChangeStatus = 'pending' | 'applied' | 'rollback_pending' | 'rolled_back' | 'failed';

/** History of firewall and network changes (commit-confirm with automatic rollback). */
@Entity('billing_network_manager_changes')
@Index('idx_billing_network_manager_changes_item', ['itemId', 'createdAt'])
export class NetworkManagerChangeEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id', default: 'default' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'subscription_id' })
  subscriptionId!: string;

  @Column({ type: 'uuid', name: 'item_id' })
  itemId!: string;

  /** e.g. `firewall.enable`, `firewall_rule.create`, `route.add`. */
  @Column({ type: 'varchar', length: 32, name: 'kind' })
  kind!: string;

  @Column({ type: 'varchar', length: 16, name: 'status' })
  status!: NetworkManagerChangeStatus;

  /** Short, non-secret description of the change (ids, ports, networks). */
  @Column({ type: 'jsonb', name: 'details', default: () => "'{}'" })
  details!: Record<string, unknown>;

  @Column({ type: 'uuid', name: 'actor_user_id', nullable: true })
  actorUserId!: string | null;

  @Column({ type: 'boolean', name: 'as_admin', default: false })
  asAdmin!: boolean;

  @Column({ type: 'varchar', length: 300, name: 'error', nullable: true })
  error!: string | null;

  @Column({ type: 'timestamp', name: 'confirmed_at', nullable: true })
  confirmedAt!: Date | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
