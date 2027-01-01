import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

import { SubscriptionItemEntity } from '../../../entities/subscription-item.entity';
import type {
  SwarmAvailability,
  SwarmNodeReason,
  SwarmNodeState,
  SwarmRole,
} from '../constants/container-swarm.constants';

import { ContainerSwarmEntity } from './container-swarm.entity';

/** What placement rules of a compose file can ask for, as Docker reported it last. */
export interface SwarmNodeFactsRecord {
  hostname: string;
  os: string;
  arch: string;
  labels: Record<string, string>;
  engineLabels: Record<string, string>;
}

/** Server assigned to a swarm. Role and availability are what the customer wants; the reconciler applies them. */
@Entity('billing_container_swarm_nodes')
@Index('idx_billing_container_swarm_nodes_swarm', ['swarmId'])
@Index('uq_billing_container_swarm_nodes_item', ['itemId'], { unique: true })
export class ContainerSwarmNodeEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id', default: 'default' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'swarm_id' })
  swarmId!: string;

  @ManyToOne(() => ContainerSwarmEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'swarm_id' })
  swarm?: ContainerSwarmEntity;

  @Column({ type: 'uuid', name: 'subscription_id' })
  subscriptionId!: string;

  @Column({ type: 'uuid', name: 'item_id' })
  itemId!: string;

  @ManyToOne(() => SubscriptionItemEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'item_id' })
  item?: SubscriptionItemEntity;

  @Column({ type: 'varchar', length: 16, name: 'role', default: 'worker' })
  role!: SwarmRole;

  @Column({ type: 'varchar', length: 16, name: 'availability', default: 'active' })
  availability!: SwarmAvailability;

  @Column({ type: 'varchar', length: 16, name: 'state', default: 'planned' })
  state!: SwarmNodeState;

  @Column({ type: 'varchar', length: 32, name: 'reason', nullable: true })
  reason!: SwarmNodeReason | null;

  /** Docker's own message for the reason, if any. */
  @Column({ type: 'varchar', length: 300, name: 'error', nullable: true })
  error!: string | null;

  @Column({ type: 'varchar', length: 32, name: 'docker_node_id', nullable: true })
  dockerNodeId!: string | null;

  /** Address in the Interconnect network the node was joined with. */
  @Column({ type: 'varchar', length: 15, name: 'address', nullable: true })
  address!: string | null;

  /** Role Docker reports. */
  @Column({ type: 'varchar', length: 16, name: 'actual_role', nullable: true })
  actualRole!: SwarmRole | null;

  @Column({ type: 'boolean', name: 'leader', default: false })
  leader!: boolean;

  @Column({ type: 'integer', name: 'task_count', default: 0 })
  taskCount!: number;

  @Column({ type: 'jsonb', name: 'facts', nullable: true })
  facts!: SwarmNodeFactsRecord | null;

  /** Remove the node without waiting for its server. */
  @Column({ type: 'boolean', name: 'force_remove', default: false })
  forceRemove!: boolean;

  @Column({ type: 'timestamptz', name: 'leaving_since', nullable: true })
  leavingSince!: Date | null;

  @Column({ type: 'timestamptz', name: 'joined_at', nullable: true })
  joinedAt!: Date | null;

  @CreateDateColumn({ type: 'timestamptz', name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz', name: 'updated_at' })
  updatedAt!: Date;
}
