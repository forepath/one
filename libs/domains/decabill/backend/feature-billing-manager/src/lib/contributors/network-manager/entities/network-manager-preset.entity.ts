import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

import type { NetworkPresetKind } from '../constants/network-presets.constants';
import type { NetworkPresetSpec } from '../utils/network-presets.utils';

/**
 * `running`: the job applies the waiting assignments one after another. A failure stops the rollout only for its customer
 * (`rolloutHeld` of the assignments).
 */
export type NetworkPresetRolloutState = 'idle' | 'running';

/** Reusable set of firewall rules, or IDS / IPS settings. */
@Entity('billing_network_manager_presets')
export class NetworkManagerPresetEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id', default: 'default' })
  tenantId!: string;

  @Column({ type: 'varchar', length: 16, name: 'kind' })
  kind!: NetworkPresetKind;

  /** Null: provided to every customer, changed by admins only. */
  @Column({ type: 'uuid', name: 'user_id', nullable: true })
  userId!: string | null;

  @Column({ type: 'varchar', length: 100, name: 'name' })
  name!: string;

  @Column({ type: 'varchar', length: 500, name: 'description', default: '' })
  description!: string;

  @Column({ type: 'jsonb', name: 'spec' })
  spec!: NetworkPresetSpec;

  /** Goes up with every change of the content (not of name or description). */
  @Column({ type: 'int', name: 'version', default: 1 })
  version!: number;

  @Column({ type: 'varchar', length: 16, name: 'rollout_state', default: 'idle' })
  rolloutState!: NetworkPresetRolloutState;

  /** Held by the API replica that runs the rollout. */
  @Column({ type: 'timestamptz', name: 'rollout_lease_until', nullable: true })
  rolloutLeaseUntil!: Date | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
