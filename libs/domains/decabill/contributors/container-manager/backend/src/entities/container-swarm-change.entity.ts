import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/** History of a swarm: what somebody asked for and what happened on the servers. */
@Entity('billing_container_swarm_changes')
@Index('idx_billing_container_swarm_changes_swarm', ['swarmId', 'createdAt'])
export class ContainerSwarmChangeEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id', default: 'default' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'swarm_id' })
  swarmId!: string;

  /** e.g. `swarm.start`, `node.join`, `stack.deploy`. */
  @Column({ type: 'varchar', length: 48, name: 'kind' })
  kind!: string;

  @Column({ type: 'varchar', length: 16, name: 'status' })
  status!: 'done' | 'failed';

  /** Names, roles and numbers only. */
  @Column({ type: 'jsonb', name: 'details', default: () => "'{}'" })
  details!: Record<string, string | number | boolean>;

  @Column({ type: 'varchar', length: 300, name: 'error', nullable: true })
  error!: string | null;

  /** Null: done by Decabill. */
  @Column({ type: 'uuid', name: 'actor_user_id', nullable: true })
  actorUserId!: string | null;

  @Column({ type: 'boolean', name: 'as_admin', default: false })
  asAdmin!: boolean;

  @CreateDateColumn({ type: 'timestamptz', name: 'created_at' })
  createdAt!: Date;
}
