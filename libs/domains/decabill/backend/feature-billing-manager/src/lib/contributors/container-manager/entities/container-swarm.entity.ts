import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

import type { SwarmState } from '../constants/container-swarm.constants';

/** Port a service of the swarm publishes: reachable on every node. */
export interface SwarmPublishedPort {
  protocol: 'tcp' | 'udp';
  port: number;
}

/**
 * Docker swarm across servers of one customer that share an Interconnect network. Planned swarms change nothing on
 * the servers. Join tokens are never stored.
 */
@Entity('billing_container_swarms')
@Index('idx_billing_container_swarms_user', ['tenantId', 'userId'])
@Index('idx_billing_container_swarms_network', ['networkId'])
@Index('uq_billing_container_swarms_user_name', ['tenantId', 'userId', 'name'], { unique: true })
export class ContainerSwarmEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id', default: 'default' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'user_id' })
  userId!: string;

  @Column({ type: 'varchar', length: 64, name: 'name' })
  name!: string;

  @Column({ type: 'varchar', length: 500, name: 'description', default: '' })
  description!: string;

  /** Interconnect network, fixed for the life of the swarm. */
  @Column({ type: 'uuid', name: 'network_id' })
  networkId!: string;

  @Column({ type: 'varchar', length: 16, name: 'state', default: 'planned' })
  state!: SwarmState;

  /** Docker's id of the swarm; null until it was created. */
  @Column({ type: 'varchar', length: 64, name: 'cluster_id', nullable: true })
  clusterId!: string | null;

  /** Ingress and shared network are set up. */
  @Column({ type: 'boolean', name: 'networks_ready', default: false })
  networksReady!: boolean;

  @Column({ type: 'varchar', length: 18, name: 'address_pool', nullable: true })
  addressPool!: string | null;

  /** MTU of the overlay networks. */
  @Column({ type: 'integer', name: 'mtu', nullable: true })
  mtu!: number | null;

  /** A node left: its join tokens have to be replaced. */
  @Column({ type: 'boolean', name: 'rotate_tokens', default: false })
  rotateTokens!: boolean;

  /** Dissolve without waiting for servers that do not answer. */
  @Column({ type: 'boolean', name: 'dissolve_force', default: false })
  dissolveForce!: boolean;

  @Column({ type: 'jsonb', name: 'published_ports', default: () => "'[]'" })
  publishedPorts!: SwarmPublishedPort[];

  @Column({ type: 'varchar', length: 300, name: 'error', nullable: true })
  error!: string | null;

  @Column({ type: 'uuid', name: 'lease_token', nullable: true })
  leaseToken!: string | null;

  /** One process works on a swarm at a time. */
  @Column({ type: 'timestamptz', name: 'leased_until', nullable: true })
  leasedUntil!: Date | null;

  @Column({ type: 'timestamptz', name: 'started_at', nullable: true })
  startedAt!: Date | null;

  @Column({ type: 'timestamptz', name: 'last_checked_at', nullable: true })
  lastCheckedAt!: Date | null;

  @CreateDateColumn({ type: 'timestamptz', name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz', name: 'updated_at' })
  updatedAt!: Date;
}
