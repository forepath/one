import { Column, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm';

/** Last known update state of a service (collect job and finished runs), for the item summary and webhooks. */
@Entity('billing_update_manager_summaries')
export class UpdateManagerSummaryEntity {
  @PrimaryColumn({ type: 'uuid', name: 'item_id' })
  itemId!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id', default: 'default' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'subscription_id' })
  subscriptionId!: string;

  @Column({ type: 'varchar', length: 64, name: 'os_id', nullable: true })
  osId!: string | null;

  @Column({ type: 'varchar', length: 32, name: 'os_version', nullable: true })
  osVersion!: string | null;

  /** Detected managers with their pending / security counts (`[{ manager, pendingCount, securityCount }]`). */
  @Column({ type: 'jsonb', name: 'managers', default: () => "'[]'" })
  managers!: Array<{ manager: string; pendingCount: number; securityCount: number }>;

  @Column({ type: 'int', name: 'pending_count', default: 0 })
  pendingCount!: number;

  @Column({ type: 'int', name: 'security_count', default: 0 })
  securityCount!: number;

  @Column({ type: 'boolean', name: 'reboot_required', default: false })
  rebootRequired!: boolean;

  @Column({ type: 'varchar', length: 16, name: 'automatic_updates', nullable: true })
  automaticUpdates!: string | null;

  @Column({ type: 'boolean', name: 'tooling_installed', default: false })
  toolingInstalled!: boolean;

  @Column({ type: 'timestamptz', name: 'last_checked_at' })
  lastCheckedAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
