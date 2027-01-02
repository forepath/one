import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/**
 * One Update Manager task on a host (refresh, upgrade, install, remove, hold, automatic updates, reboot, tooling): it
 * runs detached on the host (`decabill-update-manager-<id>` unit); the row tracks its state and keeps the log tail.
 */
@Entity('billing_update_manager_runs')
@Index('idx_billing_update_manager_runs_item_started', ['subscriptionItemId', 'startedAt'])
export class UpdateManagerRunEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id', default: 'default' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'subscription_id' })
  subscriptionId!: string;

  @Column({ type: 'uuid', name: 'subscription_item_id' })
  subscriptionItemId!: string;

  @Column({ type: 'varchar', length: 32, name: 'action' })
  action!: string;

  @Column({ type: 'varchar', length: 16, name: 'manager', nullable: true })
  manager!: string | null;

  @Column({ type: 'jsonb', name: 'packages', default: () => "'[]'" })
  packages!: string[];

  /** Upgrade scope or automatic-updates mode. */
  @Column({ type: 'varchar', length: 16, name: 'run_option', nullable: true })
  option!: string | null;

  @Column({ type: 'varchar', length: 16, name: 'status' })
  status!: string;

  @Column({ type: 'int', name: 'exit_code', nullable: true })
  exitCode!: number | null;

  @Column({ type: 'text', name: 'log_tail', nullable: true })
  logTail!: string | null;

  @Column({ type: 'uuid', name: 'actor_user_id', nullable: true })
  actorUserId!: string | null;

  @Column({ type: 'boolean', name: 'as_admin', default: false })
  asAdmin!: boolean;

  @Column({ type: 'timestamptz', name: 'started_at' })
  startedAt!: Date;

  @Column({ type: 'timestamptz', name: 'finished_at', nullable: true })
  finishedAt!: Date | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
