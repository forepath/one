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
import type { SwarmVolumeCopyState } from '../constants/container-swarm-volumes.constants';

import { ContainerSwarmVolumeEntity } from './container-swarm-volume.entity';

/** Directory of a volume on one server, as it was seen last. `retired`: the volume moved away, never used again. */
@Entity('billing_container_swarm_volume_copies')
@Index('uq_billing_container_swarm_volume_copies_item', ['volumeId', 'itemId'], { unique: true })
export class ContainerSwarmVolumeCopyEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id', default: 'default' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'volume_id' })
  volumeId!: string;

  @ManyToOne(() => ContainerSwarmVolumeEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'volume_id' })
  volume?: ContainerSwarmVolumeEntity;

  @Column({ type: 'uuid', name: 'item_id' })
  itemId!: string;

  @ManyToOne(() => SubscriptionItemEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'item_id' })
  item?: SubscriptionItemEntity;

  @Column({ type: 'varchar', length: 16, name: 'state', default: 'creating' })
  state!: SwarmVolumeCopyState;

  /**
   * Highest counter seen: a lower one on the server means older data. A restore continues at the current time. For a
   * retired copy the one it was locked with: only a restore raises it.
   */
  @Column({ type: 'bigint', name: 'count', default: 0, transformer: { from: Number, to: (value: number) => value } })
  count!: number;

  /** Held data at least once. */
  @Column({ type: 'boolean', name: 'used', default: false })
  used!: boolean;

  /** The server confirmed that it keeps the outdated copy locked. */
  @Column({ type: 'boolean', name: 'held', default: false })
  held!: boolean;

  /** Last restore of a backup into it. */
  @Column({ type: 'timestamptz', name: 'restored_at', nullable: true })
  restoredAt!: Date | null;

  /** When that backup was made; null: not known. */
  @Column({ type: 'timestamptz', name: 'backup_at', nullable: true })
  backupAt!: Date | null;

  @Column({ type: 'timestamptz', name: 'seen_at', nullable: true })
  seenAt!: Date | null;

  @CreateDateColumn({ type: 'timestamptz', name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz', name: 'updated_at' })
  updatedAt!: Date;
}
