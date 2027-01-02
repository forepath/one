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

import type {
  SwarmVolumeKind,
  SwarmVolumeReason,
  SwarmVolumeState,
} from '../constants/container-swarm-volumes.constants';
import type { SwarmVolumeCandidate, SwarmVolumeDecision, SwarmVolumeUser } from '../types/swarm-volumes.types';

import { ContainerSwarmEntity } from './container-swarm.entity';

/**
 * Local data of a stack. Pinned to one server (`itemId`), except for global services (`perServer`), which keep
 * separate data on every server. Stays when its stack is removed, so its data is found again.
 */
@Entity('billing_container_swarm_volumes')
@Index('uq_billing_container_swarm_volumes_key', ['swarmId', 'stackName', 'key'], { unique: true })
export class ContainerSwarmVolumeEntity {
  /** Also the name of the directory on the server. */
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id', default: 'default' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'swarm_id' })
  swarmId!: string;

  @ManyToOne(() => ContainerSwarmEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'swarm_id' })
  swarm?: ContainerSwarmEntity;

  /** Empty: the file names the Docker volume itself, so every stack of the swarm means the same one. */
  @Column({ type: 'varchar', length: 63, name: 'stack_name' })
  stackName!: string;

  /** Volume name of the file, path of the server, or `<service>:<path>` for volumes without a name. */
  @Column({ type: 'varchar', length: 300, name: 'key' })
  key!: string;

  @Column({ type: 'varchar', length: 16, name: 'kind' })
  kind!: SwarmVolumeKind;

  /** Path of the customer on the server (`bind` and `device`). */
  @Column({ type: 'varchar', length: 4096, name: 'path', nullable: true })
  path!: string | null;

  /** Docker volume an earlier deployment would have used; null: none can exist. */
  @Column({ type: 'varchar', length: 255, name: 'earlier_name', nullable: true })
  earlierName!: string | null;

  /** Declared by the image of the service, not by the file. */
  @Column({ type: 'boolean', name: 'from_image', default: false })
  fromImage!: boolean;

  @Column({ type: 'boolean', name: 'per_server', default: false })
  perServer!: boolean;

  /** Services of the saved stacks; empty: kept, but not used by any. */
  @Column({ type: 'jsonb', name: 'users', default: () => "'[]'" })
  users!: SwarmVolumeUser[];

  /** Server it is pinned to. No reference: the pin outlives the server. */
  @Column({ type: 'uuid', name: 'item_id', nullable: true })
  itemId!: string | null;

  /** Name of that server, also when it is gone. */
  @Column({ type: 'varchar', length: 255, name: 'server_name', nullable: true })
  serverName!: string | null;

  @Column({ type: 'varchar', length: 16, name: 'state', default: 'planned' })
  state!: SwarmVolumeState;

  @Column({ type: 'varchar', length: 32, name: 'reason', nullable: true })
  reason!: SwarmVolumeReason | null;

  @Column({ type: 'jsonb', name: 'candidates', default: () => "'[]'" })
  candidates!: SwarmVolumeCandidate[];

  @Column({ type: 'jsonb', name: 'decision', nullable: true })
  decision!: SwarmVolumeDecision | null;

  /** Its directory was created once: from then on Decabill never creates it again on its own. */
  @Column({ type: 'timestamptz', name: 'placed_at', nullable: true })
  placedAt!: Date | null;

  @CreateDateColumn({ type: 'timestamptz', name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz', name: 'updated_at' })
  updatedAt!: Date;
}
