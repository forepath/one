import { createAes256GcmTransformer } from '@forepath/shared/backend';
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

import type { SwarmStackState } from '../constants/container-swarm.constants';
import type { PublishedPortRange } from '../utils/container-compose-document.utils';

import { ContainerSwarmEntity } from './container-swarm.entity';

/** Stack of a swarm: the compose file and `.env` (encrypted). Deployed once the swarm runs. */
@Entity('billing_container_swarm_stacks')
@Index('uq_billing_container_swarm_stacks_name', ['swarmId', 'name'], { unique: true })
export class ContainerSwarmStackEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id', default: 'default' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'swarm_id' })
  swarmId!: string;

  @ManyToOne(() => ContainerSwarmEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'swarm_id' })
  swarm?: ContainerSwarmEntity;

  @Column({ type: 'varchar', length: 63, name: 'name' })
  name!: string;

  @Column({ type: 'text', name: 'compose_yaml', transformer: createAes256GcmTransformer() })
  composeYaml!: string;

  @Column({ type: 'text', name: 'env_file', nullable: true, transformer: createAes256GcmTransformer() })
  envFile!: string | null;

  /** Add-on that manages the stack, and what it is for there; null: a stack of the customer. */
  @Column({ type: 'varchar', length: 64, name: 'owner_module', nullable: true })
  ownerModule!: string | null;

  @Column({ type: 'varchar', length: 128, name: 'owner_ref', nullable: true })
  ownerRef!: string | null;

  /**
   * The name is ours in Docker: nothing else had it before the first deployment. Until then a stack of the same name in
   * the swarm belongs to somebody else, and is neither changed nor removed.
   */
  @Column({ type: 'boolean', name: 'claimed', default: false })
  claimed!: boolean;

  /** Ports the saved file publishes. */
  @Column({ type: 'jsonb', name: 'published_ports', default: () => "'[]'" })
  publishedPorts!: PublishedPortRange[];

  @Column({ type: 'varchar', length: 16, name: 'state', default: 'pending' })
  state!: SwarmStackState;

  @Column({ type: 'varchar', length: 2000, name: 'error', nullable: true })
  error!: string | null;

  /** Since when it waits for containers that still stop. */
  @Column({ type: 'timestamptz', name: 'waiting_since', nullable: true })
  waitingSince!: Date | null;

  /** Services with local data that Swarm no longer starts: they failed as often as their `max_attempts` allows. */
  @Column({ type: 'jsonb', name: 'stopped_services', default: () => "'[]'" })
  stoppedServices!: string[];

  /** Raised with every save, so a deploy that was overtaken by a newer save is repeated. */
  @Column({ type: 'integer', name: 'revision', default: 1 })
  revision!: number;

  @Column({ type: 'timestamptz', name: 'last_deployed_at', nullable: true })
  lastDeployedAt!: Date | null;

  @CreateDateColumn({ type: 'timestamptz', name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz', name: 'updated_at' })
  updatedAt!: Date;
}
