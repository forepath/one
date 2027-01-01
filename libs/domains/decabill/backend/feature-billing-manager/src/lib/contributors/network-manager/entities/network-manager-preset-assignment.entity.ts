import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

import type { NetworkPresetIssue, NetworkPresetKind, NetworkPresetState } from '../constants/network-presets.constants';
import type { NetworkPresetSpec } from '../utils/network-presets.utils';

/** A preset on one service. */
@Entity('billing_network_manager_preset_assignments')
@Index('ix_billing_network_manager_preset_assignments_preset', ['presetId', 'createdAt'])
export class NetworkManagerPresetAssignmentEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id', default: 'default' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'preset_id' })
  presetId!: string;

  @Column({ type: 'varchar', length: 16, name: 'kind' })
  kind!: NetworkPresetKind;

  @Column({ type: 'uuid', name: 'subscription_id' })
  subscriptionId!: string;

  @Column({ type: 'uuid', name: 'item_id' })
  itemId!: string;

  /** Customer of the service: a failure stops the rollout for the services of this customer only. */
  @Column({ type: 'uuid', name: 'owner_user_id' })
  ownerUserId!: string;

  /** Rules (by id) or protections (by key) switched on or off for this service only. */
  @Column({ type: 'jsonb', name: 'overrides', default: () => "'{}'" })
  overrides!: Record<string, boolean>;

  @Column({ type: 'varchar', length: 24, name: 'state', default: 'pending' })
  state!: NetworkPresetState;

  /**
   * Not taken by the rollout: it failed on another service of the same customer and waits to be resumed, or a request is
   * applying the preset right now.
   */
  @Column({ type: 'boolean', name: 'rollout_held', default: false })
  rolloutHeld!: boolean;

  /** Tries of the rollout in a row that found another change running on the server. */
  @Column({ type: 'int', name: 'busy_rounds', default: 0 })
  busyRounds!: number;

  /** Last of these tries: the next one follows a minute later at the earliest. */
  @Column({ type: 'timestamptz', name: 'busy_at', nullable: true })
  busyAt!: Date | null;

  /** Version and content the server has; null before the first successful rollout. */
  @Column({ type: 'int', name: 'applied_version', nullable: true })
  appliedVersion!: number | null;

  @Column({ type: 'jsonb', name: 'applied_spec', nullable: true })
  appliedSpec!: NetworkPresetSpec | null;

  @Column({ type: 'jsonb', name: 'issues', default: () => "'[]'" })
  issues!: NetworkPresetIssue[];

  @Column({ type: 'varchar', length: 300, name: 'error', nullable: true })
  error!: string | null;

  @Column({ type: 'timestamp', name: 'applied_at', nullable: true })
  appliedAt!: Date | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
